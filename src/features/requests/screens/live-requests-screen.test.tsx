import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import type { ReactElement } from 'react'

import { LiveRequestDetailsScreen, RequestHistoryScreen, LiveRequestsScreen } from '@/features/requests'
import { accessRequestEventList, accessRequestGet } from '@/shared/api/generated/api/access-requests/access-requests'
import { meAccessRequestList } from '@/shared/api/generated/api/me/me'
import { setAppLanguage } from '@/shared/i18n/i18n'

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) }
const mockPreventRemove = jest.fn()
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
  usePreventRemove: (prevent: boolean) => mockPreventRemove(prevent)
}))
jest.mock('@/shared/api/session-context', () => ({ useSession: () => mockSession }))
jest.mock('@/shared/api/use-account-profile', () => ({
  useAccountProfile: () => ({ data: { roles: ['EMPLOYEE'], employee: { unplaced: false } }, isError: false })
}))
jest.mock('@/shared/api/generated/api/me/me', () => ({ meAccessRequestList: jest.fn() }))
jest.mock('@/shared/api/generated/api/access-requests/access-requests', () => ({
  accessRequestGet: jest.fn(),
  accessRequestEventList: jest.fn(),
  accessRequestWithdraw: jest.fn()
}))

const id = '01234567-89ab-cdef-0123-456789abcdef'
function renderScreen(element: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } }
  })
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>)
}

beforeEach(async () => {
  await setAppLanguage('vi', false)
  jest.clearAllMocks()
  mockSession.state = 'authenticated'
  jest.mocked(accessRequestEventList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'EVENTS',
      data: {
        items: [],
        pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 }
      }
    }
  })
  jest.mocked(meAccessRequestList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'REQUEST.LISTED',
      data: {
        items: [
          {
            id,
            type: 'GRANT',
            branch: 'PAID_IN_CATALOG',
            state: 'PENDING',
            routing: { mode: 'VIA_HEAD', oneStepReason: null },
            plan: { planId: id, planName: 'Pro', applicationId: id, applicationName: 'Figma' },
            softwareName: null,
            beneficiary: null,
            lineCount: 1,
            termMonths: 12,
            expectedEndDate: null,
            submittedAt: '2026-11-09T00:00:00Z',
            updatedAt: '2026-11-09T00:00:00Z',
            needStep: { state: 'PENDING', assignee: null, waitingReason: null },
            spend: null,
            outcome: null,
            withdrawal: null,
            canWithdraw: true,
            involvement: 'SENT',
            myLine: null,
            ticketRef: null
          }
        ],
        pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 }
      }
    }
  })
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
          state: 'PENDING',
          routing: { mode: 'VIA_HEAD', oneStepReason: null },
          plan: { planId: id, planName: 'Pro', applicationId: id, applicationName: 'Figma' },
          proposal: null,
          department: { id, code: 'IT', name: 'IT' },
          costCenter: null,
          requester: { employeeId: id, employeeCode: 'E1', fullName: 'An' },
          beneficiary: null,
          lineCount: 1,
          businessReason: 'Thiết kế',
          termMonths: 12,
          expectedEndDate: null,
          serviceAccount: null,
          limitExemption: null,
          renewal: null,
          planSwitch: null,
          spend: null,
          budgetYear: null,
          pricing: {
            status: 'NOT_APPLICABLE',
            missingReason: null,
            amount: null,
            unitPrice: null,
            billingCycle: null,
            kind: null,
            months: null,
            monthlyPrice: null,
            nextYearAmount: null
          },
          cost: null,
          policy: { version: 1, hasSpendStep: true, slaWorkingDays: 2 },
          submittedAt: '2026-11-09T00:00:00Z',
          needStep: {
            id,
            state: 'PENDING',
            assignee: null,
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
          latestReply: null
        }
      }
    }
  })
})

test('lists server requests and opens their details', async () => {
  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Figma')
  screen.getByText('Chờ xử lý')
  expect(meAccessRequestList).toHaveBeenCalledWith(
    { view: 'open', involvement: 'ALL', page: 1, pageSize: 5 },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  await fireEvent.press(screen.getByRole('button', { name: 'Tạo yêu cầu' }))
  expect(mockRouter.push).toHaveBeenCalledWith('/live-request-create')
  await fireEvent.press(screen.getByRole('button', { name: 'Xem yêu cầu cho Figma' }))
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/live-requests/[requestId]', params: { requestId: id } })
})

test('identifies requests created for the signed-in user', async () => {
  const response = await jest.mocked(meAccessRequestList)()
  if (!response.data.data) throw new Error('Expected request list')
  const item = response.data.data.items[0]
  jest.mocked(meAccessRequestList).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: { ...response.data.data, items: [{ ...item, involvement: 'FOR_ME', canWithdraw: false, ticketRef: null }] }
    }
  })

  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Yêu cầu được tạo cho bạn')
  expect(screen.queryByRole('button', { name: 'Rút yêu cầu cho Figma' })).toBeNull()
})

test('labels an individual item of a ticket without adding bulk actions', async () => {
  const response = await jest.mocked(meAccessRequestList)()
  if (!response.data.data) throw new Error('Expected request list')
  jest.mocked(meAccessRequestList).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        items: response.data.data.items.map((item) => ({
          ...item,
          ticketRef: { id: 'private-ticket', position: 2, itemCount: 3 }
        }))
      }
    }
  })
  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Mục 2/3 của phiếu')
  expect(screen.queryByText('private-ticket')).toBeNull()
})

test('shows the returned-for-revision state from the server', async () => {
  const response = await jest.mocked(meAccessRequestList)()
  if (!response.data.data) throw new Error('Expected request list')
  const item = response.data.data.items[0]
  jest.mocked(meAccessRequestList).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: { ...response.data.data, items: [{ ...item, state: 'AWAITING_REQUESTER_REVISION' }] }
    }
  })
  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Cần bạn bổ sung thông tin')
})

test('shows actual request events and supports pagination', async () => {
  jest.mocked(accessRequestEventList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'EVENTS',
      data: {
        items: [
          {
            id: 'event-1',
            kind: 'RETURNED_TO_REQUESTER',
            occurredAt: '2026-11-09T00:00:00Z',
            actor: { employeeId: id, employeeCode: 'E1', fullName: 'An' },
            actorKind: 'USER',
            actorRole: 'MANAGER',
            line: null,
            reason: 'Cần bổ sung'
          }
        ],
        pagination: { page: 1, pageSize: 20, totalItems: 21, totalPages: 2 }
      }
    }
  })
  const screen = await renderScreen(<RequestHistoryScreen requestId={id} />)
  await screen.findByText('Được gửi lại để bổ sung thông tin')
  screen.getByText('Lý do: Cần bổ sung')
  expect(accessRequestEventList).toHaveBeenCalledWith(
    id,
    { page: 1, pageSize: 5 },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  await fireEvent.press(screen.getByRole('button', { name: 'Trang sau' }))
  await waitFor(() =>
    expect(accessRequestEventList).toHaveBeenCalledWith(id, { page: 2, pageSize: 5 }, expect.anything())
  )
})

test('reports timeline failures and retries', async () => {
  jest.mocked(accessRequestEventList).mockRejectedValueOnce(new Error('offline'))
  const screen = await renderScreen(<RequestHistoryScreen requestId={id} />)
  await screen.findByText('Không thể tải lịch sử yêu cầu.')
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByText('Chưa có lịch sử.')
})

test('does not offer withdrawal in the list even when the server allows it', async () => {
  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Figma')
  expect(screen.queryByRole('button', { name: 'Rút yêu cầu cho Figma' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Rút yêu cầu' })).toBeNull()
})

test('switches server view, resets page and handles empty results', async () => {
  const response = await jest.mocked(meAccessRequestList)()
  if (!response.data.data) throw new Error('Expected list data')
  const data = response.data.data
  jest.mocked(meAccessRequestList).mockImplementation(async (params) => ({
    ...response,
    data: {
      ...response.data,
      data: {
        ...data,
        items: params?.view === 'ended' || params?.page === 2 ? [] : data.items,
        pagination: { ...data.pagination, page: params?.page ?? 1, totalPages: params?.view === 'ended' ? 0 : 2 }
      }
    }
  }))
  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Figma')
  await fireEvent.press(screen.getByRole('button', { name: 'Trang sau' }))
  await screen.findByText('Không có yêu cầu trên trang này.')
  await fireEvent.press(screen.getByRole('button', { name: 'Đã kết thúc' }))
  await screen.findByText('Không có yêu cầu trên trang này.')
  expect(meAccessRequestList).toHaveBeenLastCalledWith(
    { view: 'ended', involvement: 'ALL', page: 1, pageSize: 5 },
    expect.anything()
  )
})

test('reports list failures and retries without showing demo requests', async () => {
  jest.mocked(meAccessRequestList).mockRejectedValueOnce(new Error('offline'))
  const screen = await renderScreen(<LiveRequestsScreen />)
  await screen.findByText('Không thể tải yêu cầu. Vui lòng thử lại.')
  expect(screen.queryByText('Linear Plus')).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByText('Figma')
})

test('shows detail from server and handles missing authorization with retry', async () => {
  jest.mocked(accessRequestGet).mockRejectedValueOnce({ status: 404 })
  const screen = await renderScreen(<LiveRequestDetailsScreen requestId={id} />)
  await screen.findByText('Không tìm thấy yêu cầu này hoặc bạn không có quyền xem. Nếu cần, hãy kiểm tra trên web.')
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByText('Thiết kế')
  screen.getByText('Figma')
  screen.getByText('Không giới hạn ngày')
  expect(accessRequestGet).toHaveBeenLastCalledWith(
    id,
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }))
  expect(mockRouter.replace).toHaveBeenCalledWith('/live-requests')
})

test('does not display a request returned for a different ID', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  jest.mocked(accessRequestGet).mockResolvedValueOnce({
    ...response,
    data: {
      ...response.data,
      data: { request: { ...response.data.data.request, id: '11234567-89ab-cdef-0123-456789abcdef' } }
    }
  })
  const screen = await renderScreen(<LiveRequestDetailsScreen requestId={id} />)
  await screen.findByText('Không thể tải yêu cầu này. Tài khoản của bạn có thể không có quyền xem.')
  expect(screen.queryByText('Thiết kế')).toBeNull()
  expect(accessRequestEventList).not.toHaveBeenCalled()
})

test('shows the expected end date returned by the server', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  const request = response.data.data && 'request' in response.data.data ? response.data.data.request : undefined
  if (!request) throw new Error('Expected request')
  request.expectedEndDate = '2027-06-01'
  const screen = await renderScreen(<LiveRequestDetailsScreen requestId={id} />)
  await screen.findByText(
    new Intl.DateTimeFormat('vi', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date('2027-06-01T00:00:00Z'))
  )
})

test('handles draft details without displaying invented request information in English', async () => {
  await setAppLanguage('en', false)
  jest.mocked(accessRequestGet).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'DRAFT.RETRIEVED',
      data: {
        draft: {
          id,
          kind: 'INDIVIDUAL',
          departmentId: id,
          planId: id,
          beneficiaryCount: 1,
          createdAt: '2026-11-09T00:00:00Z'
        }
      }
    }
  })
  const screen = await renderScreen(<LiveRequestDetailsScreen requestId={id} />)
  await screen.findByText('Draft')
  screen.getByText('Draft editing is not available on mobile yet.')
  expect(screen.queryByText('Figma')).toBeNull()
})

test('does not display a draft returned for a different ID', async () => {
  jest.mocked(accessRequestGet).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'DRAFT.RETRIEVED',
      data: {
        draft: {
          id: '11234567-89ab-cdef-0123-456789abcdef',
          kind: 'INDIVIDUAL',
          departmentId: id,
          planId: id,
          beneficiaryCount: 1,
          createdAt: '2026-11-09T00:00:00Z'
        }
      }
    }
  })
  const screen = await renderScreen(<LiveRequestDetailsScreen requestId={id} />)
  await screen.findByText('Không thể tải yêu cầu này. Tài khoản của bạn có thể không có quyền xem.')
  expect(screen.queryByText('Bản nháp')).toBeNull()
  expect(accessRequestEventList).not.toHaveBeenCalled()
})
