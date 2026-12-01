import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, waitFor } from '@testing-library/react-native'

import { LiveRequestDetailsScreen } from '@/features/requests'
import {
  accessRequestEventList,
  accessRequestGet,
  accessRequestWithdraw
} from '@/shared/api/generated/api/access-requests/access-requests'
import { setAppLanguage } from '@/shared/i18n/i18n'
import { meAccessRequestList } from '@/shared/api/generated/api/me/me'

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) }
const mockSession = {
  state: 'authenticated',
  read: <T,>(operation: (token: string) => Promise<T>) => operation('test-token'),
  write: <T,>(operation: (token: string) => Promise<T>) => operation('test-token')
}
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => mockRouter,
  useFocusEffect: (callback: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(callback, [callback])
}))
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  usePreventRemove: jest.fn()
}))
jest.mock('@/shared/api/session-context', () => ({ useSession: () => mockSession }))
jest.mock('@/shared/api/use-account-profile', () => ({
  useAccountProfile: () => ({
    data: mockProfile,
    isError: false
  })
}))
jest.mock('@/shared/api/generated/api/access-requests/access-requests', () => ({
  accessRequestGet: jest.fn(),
  accessRequestEventList: jest.fn(),
  accessRequestWithdraw: jest.fn()
}))
jest.mock('@/shared/api/generated/api/me/me', () => ({ meAccessRequestList: jest.fn() }))

const id = '01234567-89ab-cdef-0123-456789abcdef'
const mockProfile = {
  roles: ['EMPLOYEE'],
  employee: { id, unplaced: false },
  managerScope: null as { departmentId: string } | null
}

function mockRequest(state: string, extra: Record<string, unknown> = {}) {
  jest.mocked(meAccessRequestList).mockResolvedValue({
    data: {
      data: {
        items: [{ id, canWithdraw: ['PENDING', 'AWAITING_REQUESTER_REVISION'].includes(state), ticketRef: null }],
        pagination: { page: 1, totalPages: 1 }
      }
    }
  } as never)
  jest.mocked(accessRequestGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'REQUEST.RETRIEVED',
      data: {
        request: {
          id,
          type: 'GRANT',
          branch: 'PAID_IN_CATALOG',
          state,
          routing: { mode: 'VIA_HEAD', oneStepReason: null },
          plan: { planId: id, planName: 'Pro', applicationId: id, applicationName: 'Figma' },
          proposal: null,
          department: { id, code: 'IT', name: 'IT' },
          costCenter: null,
          requester: { employeeId: id, employeeCode: 'E1', fullName: 'An' },
          beneficiary: null,
          lineCount: 1,
          businessReason: 'Thiết kế',
          termMonths: 3,
          expectedEndDate: null,
          serviceAccount: null,
          limitExemption: null,
          renewal: null,
          spend: null,
          budgetYear: null,
          pricing: { status: 'NOT_APPLICABLE' },
          cost: null,
          policy: { version: 1, hasSpendStep: true, slaWorkingDays: 2 },
          submittedAt: '2026-11-09T00:00:00Z',
          needStep: {
            id,
            state: 'PENDING',
            assignee: { employeeId: id, employeeCode: 'M1', fullName: 'Bình' },
            routingRow: 1,
            waitingReason: null,
            slaWorkingDays: 2,
            createdAt: '2026-11-09T00:00:00Z',
            assignedAt: null,
            decidedAt: null
          },
          needDecision: null,
          withdrawal: null,
          cancellation: null,
          ticketRef: null,
          latestReply: null,
          ...extra
        }
      }
    }
  } as never)
}

function renderScreen(fromSpending = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } }
  })
  return render(
    <QueryClientProvider client={client}>
      <LiveRequestDetailsScreen requestId={id} fromSpending={fromSpending} />
    </QueryClientProvider>
  )
}

beforeEach(async () => {
  await setAppLanguage('vi', false)
  jest.clearAllMocks()
  mockProfile.roles = ['EMPLOYEE']
  mockProfile.managerScope = null
  jest.mocked(meAccessRequestList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'ACCESS_REQUESTS.LISTED',
      data: { items: [{ id, canWithdraw: true, ticketRef: null }], pagination: { page: 1, totalPages: 1 } }
    }
  } as never)
  jest.mocked(accessRequestEventList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'EVENTS',
      data: { items: [], pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } }
    }
  } as never)
})

test('a manager can withdraw a teammate’s spending request only after confirming with a reason', async () => {
  mockProfile.roles = ['MANAGER']
  mockProfile.managerScope = { departmentId: id }
  mockRequest('AWAITING_SPEND_SUBMISSION', {
    requester: { employeeId: '11234567-89ab-cdef-0123-456789abcdef', fullName: 'An' },
    spend: { stage: 'NOT_SUBMITTED', blockedReasons: [], overBy: null, refusalReason: null }
  })
  jest.mocked(accessRequestWithdraw).mockResolvedValue({
    data: { data: { request: { id, state: 'WITHDRAWN' } }, messageText: null },
    headers: new Headers()
  } as never)
  const screen = await renderScreen(true)
  await fireEvent.press(await screen.findByRole('button', { name: 'Rút yêu cầu' }))
  const confirm = screen.getByRole('button', { name: 'Xác nhận rút' })
  expect(confirm).toBeDisabled()
  await fireEvent.changeText(screen.getByLabelText('Lý do rút yêu cầu'), '  Không còn nhu cầu.  ')
  expect(accessRequestWithdraw).not.toHaveBeenCalled()
  await fireEvent.press(confirm)
  await waitFor(() =>
    expect(accessRequestWithdraw).toHaveBeenCalledWith(id, { reason: 'Không còn nhu cầu.' }, expect.anything())
  )
  await screen.findByText('Đã rút')
})

test.each([
  ['a different department', 'other-department', 'AWAITING_SPEND_SUBMISSION', 'NOT_SUBMITTED'],
  ['a request already sent to the approver', id, 'AWAITING_SPEND_DECISION', 'WAITING_SPEND_DECISION']
])('does not let the manager withdraw %s', async (_, departmentId, state, stage) => {
  mockProfile.roles = ['MANAGER']
  mockProfile.managerScope = { departmentId }
  mockRequest(state, {
    requester: { employeeId: '11234567-89ab-cdef-0123-456789abcdef', fullName: 'An' },
    spend: { stage, blockedReasons: [], overBy: null, refusalReason: null }
  })
  const screen = await renderScreen(true)
  await screen.findByText('Figma')
  expect(screen.queryByRole('button', { name: 'Rút yêu cầu' })).toBeNull()
})

test('hides withdrawal when the server denies it even though the state looks withdrawable', async () => {
  mockRequest('AWAITING_SPEND_SUBMISSION')
  jest.mocked(meAccessRequestList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'ACCESS_REQUESTS.LISTED',
      data: { items: [{ id, canWithdraw: false, ticketRef: null }], pagination: { page: 1, totalPages: 1 } }
    }
  } as never)
  const screen = await renderScreen()
  await screen.findByText('Ai cần đồng ý')
  await waitFor(() => expect(meAccessRequestList).toHaveBeenCalled())
  expect(screen.queryByRole('button', { name: 'Rút yêu cầu' })).toBeNull()
})

test('finds the server withdrawal flag on a later page for a detail opened directly', async () => {
  mockRequest('PENDING')
  jest
    .mocked(meAccessRequestList)
    .mockResolvedValueOnce({
      data: {
        data: { items: [{ id: 'other', canWithdraw: true, ticketRef: null }], pagination: { page: 1, totalPages: 2 } }
      }
    } as never)
    .mockResolvedValueOnce({
      data: { data: { items: [{ id, canWithdraw: true, ticketRef: null }], pagination: { page: 2, totalPages: 2 } } }
    } as never)
  const screen = await renderScreen()
  await screen.findByRole('button', { name: 'Rút yêu cầu' })
  expect(meAccessRequestList).toHaveBeenCalledWith(
    expect.objectContaining({ page: 2, involvement: 'SENT' }),
    expect.anything()
  )
})

test('shows the approval route and holder', async () => {
  mockRequest('PENDING')
  const screen = await renderScreen()
  await screen.findByText('Ai cần đồng ý')
  screen.getByText('Đang chờ: Bình')
})

test('shows the ticket position and latest reply without exposing internal identifiers', async () => {
  mockRequest('PENDING', {
    ticketRef: { id: 'private-ticket-id', position: 2, itemCount: 3 },
    latestReply: {
      kind: 'REQUESTER_RESUBMISSION',
      note: 'Đã bổ sung thời gian cho dự án.',
      author: { id: 'private-author-id', name: 'An' },
      createdAt: '2026-11-30T08:00:00Z'
    }
  })
  const screen = await renderScreen()
  await screen.findByText('Mục 2/3 của phiếu')
  screen.getByText('Đã bổ sung thời gian cho dự án.')
  screen.getByText('Người gửi đã bổ sung')
  expect(screen.queryByText(/private-/)).toBeNull()
})

test('keeps the history on its own screen and shows a single back button', async () => {
  mockRequest('PENDING')
  const screen = await renderScreen()
  await screen.findByText('Ai cần đồng ý')
  expect(screen.getAllByRole('button', { name: 'Quay lại' })).toHaveLength(1)
  expect(screen.queryByText('Chưa có lịch sử.')).toBeNull()
  expect(screen.queryByText(new RegExp(id))).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Lịch sử xử lý' }))
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/live-requests/[requestId]/history',
    params: { requestId: id }
  })
})

test('confirms before withdrawing and reports the returned state', async () => {
  mockRequest('PENDING')
  jest.mocked(accessRequestWithdraw).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: { success: true, messageText: null, message: 'OK', data: { request: { id, state: 'WITHDRAWN' } } }
  } as never)
  const screen = await renderScreen()
  await fireEvent.press(await screen.findByRole('button', { name: 'Rút yêu cầu' }))
  expect(accessRequestWithdraw).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận rút' }))
  await waitFor(() => expect(accessRequestWithdraw).toHaveBeenCalledWith(id, {}, expect.anything()))
  await screen.findByText('Trạng thái máy chủ trả về:')
})

test('asks in a popup first and sends nothing when the user cancels', async () => {
  mockRequest('PENDING')
  const screen = await renderScreen()
  expect(screen.queryByText('Rút yêu cầu này?')).toBeNull()
  await fireEvent.press(await screen.findByRole('button', { name: 'Rút yêu cầu' }))
  screen.getByText('Rút yêu cầu này?')
  await fireEvent.press(screen.getByRole('button', { name: 'Giữ yêu cầu' }))
  expect(screen.queryByText('Rút yêu cầu này?')).toBeNull()
  expect(accessRequestWithdraw).not.toHaveBeenCalled()
})

test('explains that a returned request is revised on the web', async () => {
  mockRequest('AWAITING_REQUESTER_REVISION')
  const screen = await renderScreen()
  await screen.findByText(/chỉ thực hiện được trên web/)
})

test('offers to request again after a rejection and opens the same application', async () => {
  mockRequest('REJECTED')
  const screen = await renderScreen()
  expect(screen.queryByRole('button', { name: 'Rút yêu cầu' })).toBeNull()
  await fireEvent.press(await screen.findByRole('button', { name: 'Xin lại Figma' }))
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/live-request-create',
    params: { applicationId: id, applicationName: 'Figma' }
  })
})

test('explains a refused withdrawal after a decision', async () => {
  mockRequest('PENDING')
  jest.mocked(accessRequestWithdraw).mockRejectedValue({
    status: 409,
    info: { error: { code: 'ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION', requestId: 'r1' } }
  })
  const screen = await renderScreen()
  await fireEvent.press(await screen.findByRole('button', { name: 'Rút yêu cầu' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận rút' }))
  await screen.findByText('Yêu cầu đã có quyết định nên không rút được nữa.')
})
