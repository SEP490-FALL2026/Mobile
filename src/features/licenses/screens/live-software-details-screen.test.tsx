import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import { LiveSoftwareDetailsScreen, SoftwareActionScreen } from '@/features/licenses'
import { accessRequestRenewalSubmit } from '@/shared/api/generated/api/access-requests/access-requests'
import { meDepartmentSoftwareList } from '@/shared/api/generated/api/department-software-list/department-software-list'
import { meSoftwareRightList } from '@/shared/api/generated/api/me/me'
import { returnRequestList, returnRequestSubmit } from '@/shared/api/generated/api/return-requests/return-requests'
import type { MySoftwarePageResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/me'
import { i18n, setAppLanguage } from '@/shared/i18n/i18n'

const mockRouter = { back: jest.fn(), canGoBack: jest.fn(() => false), replace: jest.fn() }
const mockSession = {
  state: 'authenticated',
  read: <T,>(operation: (token: string) => Promise<T>) => operation('test-token'),
  write: <T,>(operation: (token: string) => Promise<T>) => operation('test-token')
}
jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => mockRouter, useFocusEffect: jest.fn() }))
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: jest.fn() }))
jest.mock('@/shared/api/session-context', () => ({ useSession: () => mockSession }))
jest.mock('@/shared/api/generated/api/me/me', () => ({ meSoftwareRightList: jest.fn() }))
jest.mock('@/shared/api/generated/api/access-requests/access-requests', () => ({
  accessRequestRenewalSubmit: jest.fn()
}))
jest.mock('@/shared/api/generated/api/department-software-list/department-software-list', () => ({
  meDepartmentSoftwareList: jest.fn()
}))
jest.mock('@/shared/api/generated/api/return-requests/return-requests', () => ({
  returnRequestList: jest.fn(),
  returnRequestSubmit: jest.fn()
}))
jest.mock('@/shared/api/use-account-profile', () => ({
  useAccountProfile: () => ({ data: { roles: ['EMPLOYEE'], employee: { unplaced: false } }, isError: false })
}))

const assignmentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const item: MySoftwarePageResponseDtoDataItemsItem = {
  assignmentId,
  application: { id: 'app', name: 'Figma', logoUrl: null },
  plan: { id: 'plan', name: 'Professional' },
  provisioningType: 'K4',
  status: 'ENDED',
  effectiveFrom: '2026-01-01',
  grantedOn: null,
  effectiveFromLabel: 'Ngày cấp thật chưa biết',
  expectedEndDate: null,
  validUntil: '2026-10-01',
  expiringSoon: false,
  successorAssignmentId: 'successor'
}

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <LiveSoftwareDetailsScreen assignmentId={assignmentId} />
    </QueryClientProvider>
  )
}

beforeEach(async () => {
  jest.clearAllMocks()
  await setAppLanguage('vi', false)
  mockSession.state = 'authenticated'
  jest.mocked(returnRequestList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'RETURN_REQUEST.LISTED',
      messageText: null,
      data: { items: [], pagination: { page: 1, pageSize: 1, totalItems: 0, totalPages: 0 } }
    }
  })
})

test('finds an ended right after searching all current pages', async () => {
  jest.mocked(meSoftwareRightList).mockImplementation(async (params) => ({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'LISTED',
      data: {
        asOf: '2026-11-09',
        view: params?.view ?? 'current',
        items: params?.view === 'ended' ? [item] : [],
        pagination: {
          page: params?.page ?? 1,
          pageSize: 100,
          totalItems: 1,
          totalPages: params?.view === 'current' ? 2 : 1
        }
      }
    }
  }))
  const screen = await renderScreen()
  await screen.findByText('Figma')
  screen.getByText('Ngày cấp thật chưa biết')
  screen.getByText('Đã gia hạn')
  screen.getByText(/Có hiệu lực đến:/)
  expect(meSoftwareRightList).toHaveBeenCalledTimes(3)
  expect(meSoftwareRightList).toHaveBeenLastCalledWith(
    { view: 'ended', page: 1, pageSize: 100 },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }))
  expect(mockRouter.replace).toHaveBeenCalledWith('/my-software')
})

test('distinguishes missing access from a failed lookup', async () => {
  jest
    .mocked(meSoftwareRightList)
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(async (params) => ({
      status: 200,
      headers: new Headers(),
      data: {
        success: true,
        messageText: null,
        message: 'LISTED',
        data: {
          asOf: '2026-11-09',
          view: params?.view ?? 'current',
          items: [],
          pagination: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 }
        }
      }
    }))
  const screen = await renderScreen()
  await screen.findByText('Không thể tải thông tin. Vui lòng kiểm tra kết nối và thử lại.')
  expect(screen.queryByText('Không tìm thấy quyền phần mềm này trong tài khoản của bạn.')).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByText('Không tìm thấy quyền phần mềm này trong tài khoản của bạn.')
})

test('blocks renewal from a direct link when the plan is no longer listed for the department', async () => {
  jest.mocked(meSoftwareRightList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'LISTED',
      messageText: null,
      data: {
        view: 'current',
        asOf: '2026-11-09',
        items: [{ ...item, provisioningType: 'K2', status: 'ACTIVE', successorAssignmentId: null }],
        pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 }
      }
    }
  })
  jest.mocked(meDepartmentSoftwareList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'LISTED',
      messageText: null,
      data: {
        departmentId: assignmentId,
        items: [],
        pagination: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 }
      }
    }
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const screen = await render(
    <QueryClientProvider client={client}>
      <SoftwareActionScreen assignmentId={assignmentId} action='renew' />
    </QueryClientProvider>
  )
  await screen.findByText(i18n.t('requests.createLive.catalog.notListed'))
  expect(screen.queryByRole('button', { name: i18n.t('licenses.live.actions.renew') })).toBeNull()
  expect(accessRequestRenewalSubmit).not.toHaveBeenCalled()
})

test('return waits for confirmation and sends just the selected right and trimmed reason', async () => {
  jest.mocked(meSoftwareRightList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'LISTED',
      messageText: null,
      data: {
        view: 'current',
        asOf: '2026-11-09',
        items: [{ ...item, provisioningType: 'K2', status: 'ACTIVE' }],
        pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 }
      }
    }
  })
  jest.mocked(returnRequestSubmit).mockRejectedValueOnce(new Error('offline'))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } } })
  const screen = await render(
    <QueryClientProvider client={client}>
      <SoftwareActionScreen assignmentId={assignmentId} action='return' />
    </QueryClientProvider>
  )
  await fireEvent.changeText(
    await screen.findByLabelText(i18n.t('licenses.live.actions.returnReason')),
    ' Project finished '
  )
  const returnButton = screen.getByRole('button', { name: i18n.t('licenses.live.actions.return') })
  await fireEvent.press(returnButton)
  await screen.findByText(i18n.t('licenses.live.actions.returnWarning'))
  expect(returnRequestSubmit).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: i18n.t('common.cancel') }))
  expect(returnRequestSubmit).not.toHaveBeenCalled()
  await fireEvent.press(returnButton)
  await fireEvent.press(screen.getByRole('button', { name: i18n.t('licenses.live.actions.returnConfirm') }))
  await waitFor(() => expect(returnRequestSubmit).toHaveBeenCalledTimes(1))
  expect(returnRequestSubmit).toHaveBeenCalledWith({ assignmentId, reason: 'Project finished' }, expect.anything())
  await screen.findByText(i18n.t('requests.createLive.submitUncertain'))
})
