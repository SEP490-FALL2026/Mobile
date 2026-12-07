import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, waitFor, within } from '@testing-library/react-native'

import { LiveHomeScreen } from '@/features/home'
import { employeeDashboardGet } from '@/shared/api/generated/api/dashboards/dashboards'
import { notificationUnreadCount } from '@/shared/api/generated/api/notifications/notifications'
import { setAppLanguage } from '@/shared/i18n/i18n'

const mockRouter = { push: jest.fn() }
const mockSession = {
  state: 'authenticated',
  read: <T,>(operation: (token: string) => Promise<T>) => operation('test-token')
}
const mockAccount = {
  roles: ['EMPLOYEE'],
  managerScope: null as { departmentId: string; departmentCode: string; departmentName: string } | null,
  employee: { fullName: 'An', department: { name: 'IT' }, unplaced: false }
}
const mockProfile = { data: mockAccount, isError: false, refetch: jest.fn() }

jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => mockRouter }))
jest.mock('@/shared/api/session-context', () => ({ useSession: () => mockSession }))
jest.mock('@/shared/api/use-account-profile', () => ({ useAccountProfile: () => mockProfile }))
jest.mock('@/shared/api/generated/api/dashboards/dashboards', () => ({ employeeDashboardGet: jest.fn() }))
jest.mock('@/shared/api/generated/api/notifications/notifications', () => ({ notificationUnreadCount: jest.fn() }))

async function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <LiveHomeScreen />
    </QueryClientProvider>
  )
}

beforeEach(async () => {
  jest.clearAllMocks()
  await setAppLanguage('vi', false)
  mockAccount.roles = ['EMPLOYEE']
  mockAccount.managerScope = null
  mockAccount.employee.unplaced = false
  mockProfile.isError = false
  jest.mocked(employeeDashboardGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'DASHBOARD',
      data: {
        asOf: '2026-12-04',
        sections: {
          softwareRights: { state: 'COUNTED', count: 2, reason: null, sourceOperationId: 'meSoftwareRightList' },
          expiringRights: { state: 'COUNTED', count: 1, reason: null, sourceOperationId: 'meSoftwareRightList' },
          requests: { state: 'COUNTED', count: 0, reason: null, sourceOperationId: 'meAccessRequestList' },
          saasIssues: { state: 'NOT_AVAILABLE', count: null, reason: null, sourceOperationId: null }
        }
      }
    }
  })
  jest.mocked(notificationUnreadCount).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: { success: true, messageText: null, message: 'COUNT', data: { unread: 2 } }
  })
})

test('shows employee shortcuts and the live unread count', async () => {
  const screen = await renderScreen()
  await screen.findByText('2 thông báo chưa đọc')
  within(await screen.findByRole('button', { name: /Yêu cầu đang mở/ })).getByText('0')
  screen.getByText('Xin chào, An')
  expect(screen.queryByRole('button', { name: 'Duyệt nhu cầu' })).toBeNull()
  // quick actions stay folded until Sentry is tapped
  expect(screen.queryByRole('button', { name: /Tạo yêu cầu/ })).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Sentry. Mở truy cập nhanh' }))
  for (const name of ['Phần mềm của tôi', 'Yêu cầu của tôi', 'Thông báo', 'Hồ sơ']) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
  screen.getByText('Cần phần mềm mới? Mở Tạo yêu cầu để gửi đề xuất.')
  await fireEvent.press(screen.getByRole('button', { name: /Tạo yêu cầu/ }))
  expect(mockRouter.push).toHaveBeenCalledWith('/live-request-create')
})

test('opens the expiring software filter from the personal dashboard', async () => {
  const screen = await renderScreen()
  const shortcut = await screen.findByRole('button', { name: /Sắp hết hạn/ })
  await fireEvent.press(shortcut)
  await fireEvent.press(shortcut)
  expect(mockRouter.push).toHaveBeenNthCalledWith(1, {
    pathname: '/my-software',
    params: { filter: 'expiring', visit: '1' }
  })
  expect(mockRouter.push).toHaveBeenNthCalledWith(2, {
    pathname: '/my-software',
    params: { filter: 'expiring', visit: '2' }
  })
})

test('only shows need approval for a manager with active scope', async () => {
  mockAccount.roles = ['MANAGER']
  mockAccount.managerScope = { departmentId: 'id', departmentCode: 'IT', departmentName: 'IT' }
  const screen = await renderScreen()
  await screen.findByText('2 thông báo chưa đọc')
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  expect(mockRouter.push).toHaveBeenCalledWith('/live-need-approvals')
  await fireEvent.press(screen.getByRole('button', { name: 'Sentry. Mở truy cập nhanh' }))
  for (const name of ['Chờ trình', 'Yêu cầu của tôi', 'Thông báo', 'Hồ sơ']) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
  screen.getByRole('button', { name: 'Phần mềm của tôi' })
  screen.getByRole('button', { name: 'Tổng quan phòng' })
  screen.getByRole('button', { name: 'Ngân sách phòng' })
  mockAccount.managerScope = null
  await screen.rerender(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
      <LiveHomeScreen />
    </QueryClientProvider>
  )
  await waitFor(() => screen.getByText('Phạm vi trưởng phòng của bạn hiện chưa có hiệu lực.'))
  expect(screen.queryByRole('button', { name: 'Duyệt nhu cầu' })).toBeNull()
})

test.each(['SUPER_ADMIN', 'SPENDING_APPROVER'])('limits quick actions for %s', async (role) => {
  mockAccount.roles = [role]
  const screen = await renderScreen()
  await screen.findByText('2 thông báo chưa đọc')
  await fireEvent.press(screen.getByRole('button', { name: 'Sentry. Mở truy cập nhanh' }))
  await screen.findByRole('button', { name: 'Sentry. Đóng truy cập nhanh' })
  expect(screen.queryByRole('button', { name: /Tạo yêu cầu/ })).toBeNull()
  if (role === 'SPENDING_APPROVER') {
    await fireEvent.press(screen.getByRole('button', { name: 'Ngân sách công ty' }))
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/mobile-budget', params: { view: 'budget' } })
    for (const name of ['Duyệt chi', 'Thông báo', 'Hồ sơ', 'Phần mềm của tôi', 'Yêu cầu của tôi']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(screen.queryByRole('button', { name: /Quyền phần mềm|Sắp hết hạn|Yêu cầu đang mở/ })).toBeNull()
    expect(employeeDashboardGet).not.toHaveBeenCalled()
    screen.getByRole('button', { name: 'Rà soát quý' })
    screen.getByRole('button', { name: 'Phiên bản ngân sách năm' })
    await fireEvent.press(screen.getByRole('button', { name: 'Mở hàng đợi duyệt chi' }))
    expect(mockRouter.push).toHaveBeenCalledWith('/spending-approvals')
  } else {
    screen.getByRole('button', { name: 'Phần mềm của tôi' })
    expect(screen.queryByRole('button', { name: 'Duyệt chi' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ngân sách công ty' })).toBeNull()
  }
})

test('does not offer requests to an unplaced employee', async () => {
  mockAccount.employee.unplaced = true
  const screen = await renderScreen()
  await screen.findByText('2 thông báo chưa đọc')
  expect(screen.queryByRole('button', { name: 'Sentry. Mở truy cập nhanh' })).toBeNull()
  expect(screen.queryByRole('button', { name: /Tạo yêu cầu/ })).toBeNull()
})
