import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Alert, BackHandler, Platform } from 'react-native'

import { NotificationReadErrorProvider } from '@/features/inbox'
import {
  GhostSeatDecisionScreen,
  LiveNeedApprovalsScreen,
  NeedApprovalDetailScreen,
  NeedDecisionScreen,
  SpendSubmissionReviewScreen
} from '@/features/manager'
import {
  accessRequestGet,
  accessRequestNeedDecide,
  accessRequestSimilarSeatList
} from '@/shared/api/generated/api/access-requests/access-requests'
import {
  ghostSeatDecisionCreate,
  ghostSeatQueueList,
  ghostSeatRecommendationGet
} from '@/shared/api/generated/api/ghost-seats/ghost-seats'
import { meGet } from '@/shared/api/generated/api/me/me'
import { needDecisionList } from '@/shared/api/generated/api/need-decisions/need-decisions'
import { notificationList, notificationUnreadCount } from '@/shared/api/generated/api/notifications/notifications'
import { policyStepGet } from '@/shared/api/generated/api/policies/policies'
import {
  spendBatchSubmit,
  spendQueueList,
  spendReserveConfirm
} from '@/shared/api/generated/api/spend-submission/spend-submission'
import type { QueueResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/spend-submission'
import { setAppLanguage } from '@/shared/i18n/i18n'

const mockRouter = {
  replace: jest.fn(),
  push: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: jest.fn(() => false)
}
const mockRedirect = jest.fn()
const mockPreventRemove = jest.fn()
const mockSession = {
  state: 'authenticated',
  logout: jest.fn(),
  read: <T,>(fn: (token: string) => Promise<T>) => fn('test-token'),
  write: <T,>(fn: (token: string) => Promise<T>) => fn('test-token')
}
jest.mock('@/shared/ui/notice-provider', () => ({
  NoticeProvider: ({ children }: { children: React.ReactNode }) => children,
  useNotice: () => (message: string) => require('react-native').Alert.alert('Th?ng b?o', message, [{ text: '??ng' }])
}))
jest.mock('expo-router', () => ({
  Redirect: (props: { href: string }) => {
    mockRedirect(props.href)
    return null
  },
  useRouter: () => mockRouter,
  useFocusEffect: (callback: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(callback, [callback])
}))
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  usePreventRemove: (prevent: boolean) => mockPreventRemove(prevent)
}))
jest.mock('@/shared/api/session-context', () => ({ useSession: () => mockSession }))
jest.mock('@/shared/api/generated/api/need-decisions/need-decisions', () => ({ needDecisionList: jest.fn() }))
jest.mock('@/shared/api/generated/api/me/me', () => ({ meGet: jest.fn() }))
jest.mock('@/shared/api/generated/api/profile/profile', () => ({
  employeeProfileLookup: jest.fn(async () => ({ data: { data: { items: [] } } }))
}))
jest.mock('@/shared/api/generated/api/group-requests/group-requests', () => ({
  accessRequestLineList: jest.fn(async () => ({
    data: { data: { items: [], pagination: { page: 1, totalPages: 0, totalItems: 0 } } }
  }))
}))
jest.mock('@/shared/api/generated/api/policies/policies', () => ({ policyStepGet: jest.fn() }))
jest.mock('@/shared/api/generated/api/ghost-seats/ghost-seats', () => ({
  ghostSeatDecisionCreate: jest.fn(),
  ghostSeatQueueList: jest.fn(),
  ghostSeatRecommendationGet: jest.fn()
}))
jest.mock('@/shared/api/generated/api/spend-submission/spend-submission', () => ({
  spendBatchSubmit: jest.fn(),
  spendQueueList: jest.fn(),
  spendReserveConfirm: jest.fn()
}))
jest.mock('@/shared/api/generated/api/notifications/notifications', () => ({
  notificationList: jest.fn(),
  notificationUnreadCount: jest.fn(),
  notificationMarkRead: jest.fn(),
  notificationMarkAllRead: jest.fn()
}))
jest.mock('@/shared/api/generated/api/access-requests/access-requests', () => ({
  accessRequestGet: jest.fn(),
  accessRequestNeedDecide: jest.fn(),
  accessRequestSimilarSeatList: jest.fn()
}))

const id = '01234567-89ab-cdef-0123-456789abcdef'
const mockAlert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
function renderWithClient(element: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } }
  })
  return render(
    <QueryClientProvider client={client}>
      <NotificationReadErrorProvider>{element}</NotificationReadErrorProvider>
    </QueryClientProvider>
  )
}
const renderScreen = () => renderWithClient(<LiveNeedApprovalsScreen />)

test('switches between the manager queues without pushing a new screen', async () => {
  mockSpendQueue([])
  const screen = await renderScreen()
  await screen.findByRole('button', { name: 'Duyệt nhu cầu', selected: true })
  const spendTab = screen.getByRole('button', { name: 'Chờ trình', selected: false })
  expect(spendQueueList).not.toHaveBeenCalled()
  await fireEvent.press(spendTab)
  await screen.findByText('Không có đề nghị chi nào đang chờ gửi.')
  expect(screen.getByRole('button', { name: 'Chờ trình', selected: true })).toBeOnTheScreen()
  expect(screen.queryByText('1 yêu cầu được giao')).toBeNull()
  expect(mockRouter.push).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu', selected: false }))
  await screen.findByText('1 yêu cầu được giao')
})

const secondSpendId = '11234567-89ab-cdef-0123-456789abcdef'
const spendPerson = { employeeId: secondSpendId, employeeCode: 'E1', fullName: 'Nguyễn Văn An' }
const spendItem: QueueResponseDtoDataItemsItem = {
  requestId: id,
  plan: { planId: id, planName: 'Professional', applicationName: 'Figma' },
  softwareName: null,
  requester: spendPerson,
  beneficiary: spendPerson,
  lineCount: 1,
  amount: { amount: '1500000', currency: 'VND' },
  budgetYear: 2026,
  stage: 'NOT_SUBMITTED',
  budgetOutcome: 'WITHIN_BASE',
  blockedReasons: [],
  overBy: null,
  readyToSubmit: true,
  reserveDraw: null,
  reserveDrawCap: null,
  updatedAt: '2026-11-25T00:00:00Z',
  queuedAt: null,
  waitedWorkingDays: 0,
  overdue: false,
  reminders: 0,
  ticketRef: null,
  replyNoteRequired: false
}

function mockSpendQueue(items: QueueResponseDtoDataItemsItem[]) {
  jest.mocked(spendQueueList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'SPEND_QUEUE.LISTED',
      messageText: null,
      data: { items, pagination: { page: 1, pageSize: 5, totalItems: items.length, totalPages: 1 } }
    }
  })
}

test('opens one spending request and lists group and blocked items as read-only', async () => {
  mockSpendQueue([
    spendItem,
    {
      ...spendItem,
      requestId: secondSpendId,
      beneficiary: null,
      stage: 'BLOCKED',
      budgetOutcome: 'BLOCKED',
      blockedReasons: ['NO_APPROVED_BUDGET']
    }
  ])
  const screen = await renderWithClient(<LiveNeedApprovalsScreen initialQueue='spending' />)
  await screen.findByText('Chưa có ngân sách được duyệt.')
  expect(screen.queryByRole('checkbox')).toBeNull()
  await fireEvent.press(screen.getAllByRole('button', { name: 'Xem đề nghị chi cho Figma' })[0])
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/spend-submission/review',
    params: { requestId: id, page: '1' }
  })
})

function mockSpendSuccess(outcome: 'SENT_TO_APPROVER' | 'AWAITING_RESERVE_CONFIRMATION' = 'SENT_TO_APPROVER') {
  jest.mocked(spendBatchSubmit).mockResolvedValue({
    status: 201,
    headers: new Headers(),
    data: {
      success: true,
      message: 'SPEND_BATCH.SUBMITTED',
      messageText: null,
      data: {
        batch: {
          id,
          department: { id, code: 'IT' },
          submittedBy: spendPerson,
          submittedAt: '2026-11-25T00:00:00Z',
          itemCount: 1
        },
        results: [{ requestId: id, outcome, stopReason: null, reserveConfirmation: 'NOT_GIVEN' }]
      }
    }
  })
}

test('requires a reply note and confirmation before resubmitting one spending request', async () => {
  mockSpendQueue([
    { ...spendItem, replyNoteRequired: true },
    { ...spendItem, requestId: secondSpendId, plan: null, softwareName: 'Cursor' }
  ])
  mockSpendSuccess()
  const screen = await renderWithClient(<SpendSubmissionReviewScreen requestId={id} page={1} />)
  const note = await screen.findByLabelText('Ghi chú trả lời người duyệt chi')
  const send = screen.getByRole('button', { name: 'Gửi người duyệt chi' })
  expect(send).toBeDisabled()
  await fireEvent.changeText(note, 'Đã bổ sung nội dung.')
  await fireEvent.press(send)
  expect(spendBatchSubmit).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }))
  await fireEvent.press(send)
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận gửi' }))
  await screen.findByText('Đã gửi người duyệt chi')
  expect(spendBatchSubmit).toHaveBeenCalledTimes(1)
  expect(spendBatchSubmit).toHaveBeenCalledWith(
    { requestIds: [id], replyNotes: [{ requestId: id, note: 'Đã bổ sung nội dung.' }] },
    expect.anything()
  )
})

test('requires the active reserve checklist before a reserve confirmation', async () => {
  mockSpendQueue([{ ...spendItem, stage: 'RESERVE_CONFIRMATION', budgetOutcome: 'USES_RESERVE' }])
  jest.mocked(policyStepGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'POLICY.STEP',
      data: {
        policyCode: 'POL-MF1',
        policyVersionId: id,
        versionNumber: 1,
        step: {
          code: '1.6',
          title: 'Xác nhận dự phòng',
          checklist: [{ code: 'Q1', text: 'Đã kiểm tra nhu cầu?', check: 'PERSON' }]
        }
      }
    }
  })
  jest.mocked(spendReserveConfirm).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'SPEND.RESERVE_CONFIRMED',
      messageText: null,
      data: {
        reserveConfirmation: {
          requestId: id,
          result: 'BLOCKED',
          budgetOutcome: 'BLOCKED',
          blockedReasons: ['OVER_RESERVE'],
          confirmationKept: false
        }
      }
    }
  })
  const screen = await renderWithClient(<SpendSubmissionReviewScreen requestId={id} page={1} />)
  const reason = await screen.findByLabelText('Lý do dùng quỹ dự phòng (một dòng)')
  await fireEvent.changeText(reason, 'Cần cho dự án.')
  await fireEvent.press(await screen.findByRole('button', { name: 'Không' }))
  const submit = screen.getByRole('button', { name: 'Xác nhận dùng quỹ dự phòng' })
  expect(submit).toBeDisabled()
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(submit)
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận gửi' }))
  await screen.findByText('Vượt ngân sách kể cả phần dự phòng.')
  expect(spendReserveConfirm).toHaveBeenCalledWith(
    id,
    { reason: 'Cần cho dự án.', checklist: { policyVersionId: id, answers: [{ itemCode: 'Q1', answer: 'YES' }] } },
    expect.anything()
  )
  expect(spendBatchSubmit).not.toHaveBeenCalled()
})
const renderDetail = (requestId: string, source?: 'reminder') =>
  renderWithClient(<NeedApprovalDetailScreen requestId={requestId} source={source} />)
const renderDecision = (requestId: string) => renderWithClient(<NeedDecisionScreen requestId={requestId} />)

test.each([
  ['Duyệt nhu cầu', 'APPROVE', 'Duyệt nhu cầu này?'],
  ['Từ chối', 'REJECT', 'Từ chối nhu cầu này?'],
  ['Trả về', 'RETURN', 'Trả lại yêu cầu này?']
])('requires popup confirmation before the manager sends %s', async (label, outcome, title) => {
  jest.mocked(accessRequestNeedDecide).mockImplementation(() => new Promise(() => undefined))
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: label }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  if (outcome !== 'APPROVE') await fireEvent.changeText(screen.getByLabelText('Lý do từ chối'), 'Cần xem lại.')
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định' }))
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
  expect(screen.getAllByText(title).length).toBeGreaterThan(0)
  await fireEvent.press(screen.getByRole('button', { name: 'Kiểm tra lại' }))
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
  if (outcome !== 'APPROVE') screen.getByDisplayValue('Cần xem lại.')
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định' }))
  const send = screen.getByRole('button', { name: 'Xác nhận gửi' })
  await fireEvent.press(send)
  await fireEvent.press(send)
  await waitFor(() => expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1))
  expect(accessRequestNeedDecide).toHaveBeenCalledWith(
    id,
    expect.objectContaining({ decision: outcome }),
    expect.anything()
  )
})

async function confirmAndSend(screen: Awaited<ReturnType<typeof renderDecision>>) {
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định' }))
  const send = screen.queryByRole('button', { name: 'Xác nhận gửi' })
  if (send) await fireEvent.press(send)
}

beforeEach(async () => {
  jest.clearAllMocks()
  await setAppLanguage('vi', false)
  jest.mocked(policyStepGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'POLICY.STEP',
      data: {
        policyCode: 'POL-MF1',
        policyVersionId: id,
        versionNumber: 1,
        step: { code: '1.2', title: 'Duyệt nhu cầu', checklist: [{ code: 'Q1', text: 'Kiểm tra', check: 'SYSTEM' }] }
      }
    }
  })
  jest.mocked(notificationList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'NOTIFICATIONS.LISTED',
      data: {
        items: [],
        pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 }
      }
    }
  })
  jest.mocked(notificationUnreadCount).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: { success: true, messageText: null, message: 'NOTIFICATIONS.COUNTED', data: { unread: 0 } }
  })
  jest.mocked(meGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'ME.RETRIEVED',
      data: {
        appUserId: id,
        loginEmail: 'manager@example.test',
        roles: ['MANAGER'],
        employee: { id, employeeCode: 'E1', fullName: 'Manager An', department: null, unplaced: false, jobTitle: null },
        managerScope: { departmentId: id, departmentCode: 'IT', departmentName: 'Phòng IT' },
        upcomingUnits: [],
        pendingPolicyAcknowledgements: [],
        avatar: null,
        workPhone: null
      }
    }
  })
  jest.mocked(accessRequestSimilarSeatList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'ACCESS_REQUEST.SIMILAR_SEATS_LISTED',
      data: {
        items: [],
        pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 }
      }
    }
  })
  jest.mocked(needDecisionList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'NEED.LISTED',
      data: {
        items: [
          {
            requestId: id,
            stepId: id,
            stepKind: 'NEED',
            ticketRef: null,
            deciderRole: 'MANAGER',
            type: 'GRANT',
            openedAt: '2026-11-09T00:00:00Z',
            assignedAt: null,
            slaWorkingDays: 2,
            dueOn: '2026-11-12',
            plan: { planId: id, planName: 'Pro', applicationName: 'Figma' },
            softwareName: null,
            requester: { employeeId: id, employeeCode: 'E1', fullName: 'An' },
            beneficiary: null,
            lineCount: 1,
            department: { id, code: 'IT', name: 'IT' },
            businessReasonExcerpt: 'Thiết kế',
            termMonths: 12,
            expectedEndDate: null,
            pricing: { status: 'NOT_APPLICABLE', amount: null }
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

test('loads only assigned individual grants and opens real details', async () => {
  const screen = await renderScreen()
  await screen.findByText('Figma')
  expect(needDecisionList).toHaveBeenCalledWith(
    { page: 1, pageSize: 5 },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  await fireEvent.press(screen.getByRole('button', { name: 'Xem Figma do An yêu cầu' }))
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/live-need-approvals/[requestId]',
    params: { requestId: id }
  })
  expect(accessRequestGet).not.toHaveBeenCalled()
})

test('shows an assigned request on its own screen with one back button and no internal ID', async () => {
  const screen = await renderDetail(id)
  await screen.findByText('Thiết kế')
  expect(screen.getAllByRole('button', { name: 'Quay lại' })).toHaveLength(1)
  expect(screen.queryByText(new RegExp(id))).toBeNull()
  screen.getByText('Không áp dụng')
  await screen.findByText('Không có quyền hiện có cùng nhóm chức năng.')
  expect(accessRequestSimilarSeatList).toHaveBeenCalledWith(
    id,
    { page: 1, pageSize: 5 },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  expect(accessRequestGet).toHaveBeenCalledWith(
    id,
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  expect(screen.queryByText('Có (hệ thống kiểm tra)')).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Ra quyết định' }))
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/live-need-approvals/[requestId]/decide',
    params: { requestId: id }
  })
})

test('opens assigned notification work found on a later queue page', async () => {
  const response = await jest.mocked(needDecisionList)()
  if (!response.data.data) throw new Error('Expected queue')
  const data = response.data.data
  jest.mocked(needDecisionList).mockImplementation(async (params) => {
    if (params?.pageSize !== 100) return response
    const page = params.page ?? 1
    return {
      ...response,
      data: {
        ...response.data,
        data: {
          ...data,
          items: page === 1 ? [] : data.items,
          pagination: { ...data.pagination, page, totalPages: 2 }
        }
      }
    }
  })
  const screen = await renderDetail(id)
  await screen.findByText('Thiết kế')
  expect(needDecisionList).toHaveBeenCalledWith(
    { page: 2, pageSize: 100 },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  expect(accessRequestGet).toHaveBeenCalledWith(id, expect.anything())
  await screen.findByText('Không có quyền hiện có cùng nhóm chức năng.')
})

test('does not open a stale or unsupported assigned notification as an individual decision', async () => {
  const response = await jest.mocked(needDecisionList)()
  if (!response.data.data) throw new Error('Expected queue')
  const data = response.data.data
  jest.mocked(needDecisionList).mockImplementation(async (params) =>
    params?.pageSize === 100
      ? {
          ...response,
          data: { ...response.data, data: { ...data, items: [{ ...data.items[0], type: 'SERVICE_ACCOUNT' }] } }
        }
      : response
  )
  await renderDetail(id)
  await waitFor(() =>
    expect(mockAlert).toHaveBeenCalledWith(
      expect.any(String),
      'Yêu cầu không còn được giao cho bạn hoặc chưa thể duyệt trên ứng dụng. Hãy kiểm tra hàng đợi hoặc xem trên web.',
      expect.any(Array)
    )
  )
  expect(mockRouter.replace).toHaveBeenCalledWith('/live-need-approvals')
  expect(accessRequestGet).not.toHaveBeenCalled()
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
})

test('opens request detail for a need reminder not in the manager queue', async () => {
  const response = await jest.mocked(needDecisionList)()
  if (!response.data.data) throw new Error('Expected queue')
  const data = response.data.data
  jest
    .mocked(needDecisionList)
    .mockImplementation(async (params) =>
      params?.pageSize === 100 ? { ...response, data: { ...response.data, data: { ...data, items: [] } } } : response
    )
  await renderDetail(id, 'reminder')
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/live-requests/[requestId]',
      params: { requestId: id }
    })
  )
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
})

test('does not fall back to request detail when checking the assigned queue fails', async () => {
  const response = await jest.mocked(needDecisionList)()
  jest.mocked(needDecisionList).mockImplementation(async (params) => {
    if (params?.pageSize === 100) throw new Error('offline')
    return response
  })
  const screen = await renderDetail(id, 'reminder')
  await screen.findByText('Không thể kiểm tra yêu cầu trong hàng đợi được giao. Vui lòng thử lại.')
  expect(mockRouter.replace).not.toHaveBeenCalled()
  expect(accessRequestGet).not.toHaveBeenCalled()
})

test('employee cannot enter the manager workspace or load its queue', async () => {
  const response = await jest.mocked(meGet)()
  if (!response.data.data) throw new Error('Expected account')
  jest.mocked(meGet).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        roles: ['EMPLOYEE'],
        managerScope: null
      }
    }
  })

  await renderScreen()
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/my-software'))
  expect(needDecisionList).not.toHaveBeenCalled()
})

test('explains a missing manager assignment rather than displaying a fabricated queue', async () => {
  const response = await jest.mocked(meGet)()
  if (!response.data.data) throw new Error('Expected account')
  jest.mocked(meGet).mockResolvedValue({
    ...response,
    data: { ...response.data, data: { ...response.data.data, managerScope: null } }
  })
  const screen = await renderScreen()
  await screen.findByText(
    'Tài khoản chưa có phạm vi trưởng phòng đang hiệu lực. Hãy tải lại hoặc liên hệ quản trị viên.'
  )
  expect(needDecisionList).not.toHaveBeenCalled()
})

test('shows similar access returned by the backend and supports pagination', async () => {
  const response = await jest.mocked(accessRequestSimilarSeatList)(id)
  if (!response.data.data) throw new Error('Expected similar seats')
  jest.mocked(accessRequestSimilarSeatList).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: {
        items: [
          {
            assignmentId: id,
            plan: { planId: id, planName: 'Business', applicationId: id, applicationName: 'Miro' },
            accountIdentifier: 'private@example.test',
            heldSince: '2026-01-01'
          }
        ],
        pagination: { page: 1, pageSize: 20, totalItems: 21, totalPages: 2 }
      }
    }
  })
  const screen = await renderDetail(id)
  await screen.findByText('Miro')
  screen.getByText('Gói: Business')
  expect(screen.queryByText('private@example.test')).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Trang sau' }))
  await waitFor(() =>
    expect(accessRequestSimilarSeatList).toHaveBeenCalledWith(id, { page: 2, pageSize: 5 }, expect.anything())
  )
  await screen.findByText('Trang 2/2')
})

test('reports failure to load similar access and can retry', async () => {
  jest.mocked(accessRequestSimilarSeatList).mockRejectedValueOnce(new Error('offline'))
  const screen = await renderDetail(id)
  await screen.findByText('Không thể tải quyền hiện có. Vui lòng thử lại.')
  await fireEvent.press(screen.getByRole('button', { name: /Không thể tải quyền hiện có/ }))
  await screen.findByText('Không có quyền hiện có cùng nhóm chức năng.')
})

test('waits for a verified manager profile before loading assigned approvals', async () => {
  jest.mocked(meGet).mockRejectedValueOnce(new Error('offline'))
  const screen = await renderScreen()
  await screen.findByText('Không thể tải thông tin tài khoản. Vui lòng thử lại.')
  expect(needDecisionList).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByText('Figma')
})

test('does not allow a decision if detail identifies a different request', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  jest.mocked(accessRequestGet).mockResolvedValueOnce({
    ...response,
    data: { ...response.data, data: { request: { ...response.data.data.request, id: 'another-id' } } }
  })
  const screen = await renderDetail(id)
  await screen.findByText('Không thể tải yêu cầu này. Yêu cầu có thể không còn được giao cho bạn.')
  expect(screen.queryByRole('button', { name: 'Ra quyết định' })).toBeNull()
  expect(accessRequestSimilarSeatList).not.toHaveBeenCalled()
})

test('rejects with a required reason and refreshes the assigned queue', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  const request = response.data.data.request
  jest.mocked(accessRequestNeedDecide).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'NEED.DECIDED',
      data: {
        request: {
          ...request,
          needDecision: {
            decision: 'REJECTED',
            decidedBy: request.requester,
            deciderRole: 'MANAGER',
            reason: 'Chưa cần',
            decidedAt: '2026-11-10T00:00:00Z'
          }
        }
      }
    }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Từ chối' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  await confirmAndSend(screen)
  screen.getByText('Nhập lý do từ chối từ 1 đến 1000 ký tự.')
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
  await fireEvent.changeText(screen.getByLabelText('Lý do từ chối'), '  Chưa cần  ')
  await confirmAndSend(screen)
  await screen.findByText('Đã lưu quyết định. Quay lại danh sách để xem các yêu cầu cần duyệt.')
  expect(accessRequestNeedDecide).toHaveBeenCalledWith(
    id,
    {
      decision: 'REJECT',
      reason: 'Chưa cần',
      checklist: { policyVersionId: id, answers: [{ itemCode: 'Q1', answer: 'YES' }] }
    },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  await waitFor(() => expect(needDecisionList).toHaveBeenCalledTimes(2))
})

test('does not retry or report success for an uncertain approval', async () => {
  jest.mocked(accessRequestNeedDecide).mockRejectedValueOnce(new Error('offline'))
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  await confirmAndSend(screen)
  await screen.findByText('Chưa thể xác nhận quyết định. Hãy quay lại danh sách và kiểm tra trước khi thử lại.')
  expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Xác nhận quyết định' }).props.accessibilityState.disabled).toBe(true)
})

test('blocks navigation and Android system exit while a decision is in flight', async () => {
  const previousPlatform = Platform.OS
  Platform.OS = 'android'
  let back: () => boolean | null | undefined = () => false
  const subscription = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    back = handler
    return { remove: jest.fn() }
  })
  let rejectDecision: (error: Error) => void = () => {
    throw new Error('Decision was not started')
  }
  jest.mocked(accessRequestNeedDecide).mockImplementation(
    () =>
      new Promise((_resolve, reject) => {
        rejectDecision = reject
      })
  )
  try {
    const screen = await renderDecision(id)
    await screen.findByRole('header', { name: 'Figma' })
    expect(back()).toBe(false)
    await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
    await screen.findByText('Có (hệ thống kiểm tra)')
    await confirmAndSend(screen)
    await waitFor(() => {
      expect(mockPreventRemove).toHaveBeenLastCalledWith(true)
      expect(back()).toBe(true)
      expect(screen.getByRole('button', { name: 'Quay lại' }).props.accessibilityState.disabled).toBe(true)
    })
    await act(() => rejectDecision(new Error('offline')))
    await screen.findByText('Chưa thể xác nhận quyết định. Hãy quay lại danh sách và kiểm tra trước khi thử lại.')
    await waitFor(() => expect(back()).toBe(false))
    expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1)
    screen.unmount()
  } finally {
    subscription.mockRestore()
    jest.mocked(accessRequestNeedDecide).mockReset()
    Platform.OS = previousPlatform
  }
})

test('reports a server refusal when another decision already closed the step', async () => {
  jest.mocked(accessRequestNeedDecide).mockRejectedValueOnce({
    status: 409,
    info: { success: false, error: { code: 'ACCESS_REQUEST.STEP_NOT_PENDING' } }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  await confirmAndSend(screen)
  await screen.findByText('Yêu cầu này không còn chờ bạn xử lý. Hãy quay lại để xem danh sách mới nhất.')
  expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: 'Xác nhận quyết định' }).props.accessibilityState.disabled).toBe(true)
})

test('reloads a changed checklist and requires a fresh answer before another decision', async () => {
  const original = await jest.mocked(policyStepGet)('POL-MF1', '1.2')
  if (!original.data.data) throw new Error('Expected checklist')
  const policy = original.data.data
  jest
    .mocked(policyStepGet)
    .mockResolvedValueOnce(original)
    .mockResolvedValue({
      ...original,
      data: {
        ...original.data,
        data: {
          ...policy,
          policyVersionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
          step: { ...policy.step, checklist: [{ code: 'Q2', text: 'Câu hỏi mới', check: 'PERSON' }] }
        }
      }
    })
  jest.mocked(accessRequestNeedDecide).mockRejectedValueOnce({
    status: 409,
    info: { success: false, error: { code: 'POLICY.VERSION_CHANGED' } }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  await confirmAndSend(screen)
  await screen.findByText('Chính sách vừa thay đổi. Hãy tải lại câu hỏi và trả lời trước khi quyết định.')
  await fireEvent.press(screen.getByRole('button', { name: 'Tải lại câu hỏi kiểm tra' }))
  await screen.findByText('Câu hỏi mới')
  expect(screen.getByRole('button', { name: 'Xác nhận quyết định' }).props.accessibilityState.disabled).toBe(true)
  expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1)
})

test('confirms approval only after confirmation', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  const request = response.data.data.request
  jest.mocked(accessRequestNeedDecide).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'NEED.DECIDED',
      data: {
        request: {
          ...request,
          needDecision: {
            decision: 'APPROVED',
            decidedBy: request.requester,
            deciderRole: 'MANAGER',
            reason: null,
            decidedAt: '2026-11-10T00:00:00Z'
          }
        }
      }
    }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
  await confirmAndSend(screen)
  await screen.findByText('Đã lưu quyết định. Quay lại danh sách để xem các yêu cầu cần duyệt.')
  expect(accessRequestNeedDecide).toHaveBeenCalledWith(
    id,
    { decision: 'APPROVE', checklist: { policyVersionId: id, answers: [{ itemCode: 'Q1', answer: 'YES' }] } },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1)
})

test('rejects inconsistent server responses', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  jest.mocked(accessRequestNeedDecide).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: { success: true, messageText: null, message: 'NEED.DECIDED', data: { request: response.data.data.request } }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
  await confirmAndSend(screen)
  await screen.findByText('Chưa thể xác nhận quyết định. Hãy quay lại danh sách và kiểm tra trước khi thử lại.')
  expect(accessRequestNeedDecide).toHaveBeenCalledWith(
    id,
    { decision: 'APPROVE', checklist: { policyVersionId: id, answers: [{ itemCode: 'Q1', answer: 'YES' }] } },
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
  expect(accessRequestNeedDecide).toHaveBeenCalledTimes(1)
  expect(screen.queryByText(/Đã ghi nhận quyết định/)).toBeNull()
})

test('shows price from the server with an English locale', async () => {
  await setAppLanguage('en', false)
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  const request = response.data.data.request
  jest.mocked(accessRequestGet).mockResolvedValueOnce({
    ...response,
    data: {
      ...response.data,
      data: {
        request: {
          ...request,
          pricing: { ...request.pricing, status: 'PRICED', amount: { amount: '123.45', currency: 'USD' } }
        }
      }
    }
  })
  const screen = await renderDetail(id)
  await screen.findByText('$123.45')
  await screen.findByText('No existing access in the same functional group.')
  screen.getByText('Estimated request amount')
})

test('moves to the next page of assigned work', async () => {
  const response = await jest.mocked(needDecisionList)({ page: 1, pageSize: 20 })
  if (!response.data.data) throw new Error('Expected queue')
  jest.mocked(needDecisionList).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: { ...response.data.data, pagination: { ...response.data.data.pagination, totalPages: 2 } }
    }
  })
  const screen = await renderScreen()
  await screen.findByText('Figma')
  await fireEvent.press(screen.getByRole('button', { name: 'Trang sau' }))
  await waitFor(() => expect(needDecisionList).toHaveBeenCalledWith({ page: 2, pageSize: 5 }, expect.anything()))
})

test.each(['Từ chối', 'Trả về'])('reopens the answered checklist after cancelling and choosing %s', async (outcome) => {
  const response = await jest.mocked(policyStepGet)('POL-MF1', '1.2')
  if (!response.data.data) throw new Error('Expected checklist')
  jest.mocked(policyStepGet).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        step: { ...response.data.data.step, checklist: [{ code: 'Q2', text: 'Có cần không?', check: 'PERSON' }] }
      }
    }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('button', { name: 'Duyệt nhu cầu' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await fireEvent.press(screen.getByText('Chọn Có cho tất cả'))
  await fireEvent.press(screen.getByRole('button', { name: 'Ẩn câu hỏi kiểm tra' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Hủy' }))
  await fireEvent.press(screen.getByRole('button', { name: outcome }))
  await fireEvent.press(screen.getByRole('button', { name: 'Xem câu hỏi kiểm tra' }))
  expect(screen.getByText('Có cần không?')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Ẩn câu hỏi kiểm tra' }).props.accessibilityState.expanded).toBe(true)
  expect(screen.getByRole('radio', { name: 'Có' })).toBeChecked()
  await fireEvent.press(screen.getByRole('button', { name: 'Ẩn câu hỏi kiểm tra' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Xem câu hỏi kiểm tra' }))
  expect(screen.getByText('Có cần không?')).toBeVisible()
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
})

test('restores the previous checklist answer when the bulk selection is undone', async () => {
  const response = await jest.mocked(policyStepGet)('POL-MF1', '1.2')
  if (!response.data.data) throw new Error('Expected checklist')
  jest.mocked(policyStepGet).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        step: { ...response.data.data.step, checklist: [{ code: 'Q2', text: 'Có cần không?', check: 'PERSON' }] }
      }
    }
  })
  const screen = await renderDecision(id)
  await fireEvent.press(await screen.findByRole('button', { name: 'Duyệt nhu cầu' }))
  await fireEvent.press(screen.getByRole('radio', { name: 'Không' }))
  await fireEvent.press(screen.getByText('Chọn Có cho tất cả'))
  expect(screen.getByRole('radio', { name: 'Có' })).toBeChecked()
  await fireEvent.press(screen.getByRole('button', { name: 'Bỏ chọn Có cho tất cả', selected: true }))
  expect(screen.getByRole('radio', { name: 'Không' })).toBeChecked()
})

test('requires a checklist answer and blocks approval for a No', async () => {
  const response = await jest.mocked(policyStepGet)('POL-MF1', '1.2')
  if (!response.data.data) throw new Error('Expected checklist')
  jest.mocked(policyStepGet).mockResolvedValue({
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        step: { ...response.data.data.step, checklist: [{ code: 'Q2', text: 'Có cần không?', check: 'PERSON' }] }
      }
    }
  })
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có cần không?')
  expect(screen.getByRole('button', { name: 'Xác nhận quyết định' }).props.accessibilityState.disabled).toBe(true)
  await fireEvent.press(screen.getByRole('radio', { name: 'Không' }))
  screen.getByText('Không thể duyệt khi có câu trả lời Không.')
  expect(screen.getByRole('button', { name: 'Xác nhận quyết định' }).props.accessibilityState.disabled).toBe(true)
  expect(accessRequestNeedDecide).not.toHaveBeenCalled()
})

test('does not offer a decision for a step that is no longer pending', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  jest.mocked(accessRequestGet).mockResolvedValueOnce({
    ...response,
    data: {
      ...response.data,
      data: {
        request: {
          ...response.data.data.request,
          needStep: { ...response.data.data.request.needStep, state: 'CLOSED' }
        }
      }
    }
  })
  const screen = await renderDetail(id)
  await screen.findByText('Yêu cầu này không còn chờ bạn xử lý. Hãy quay lại để xem danh sách mới nhất.')
  await screen.findByText('Không có quyền hiện có cùng nhóm chức năng.')
  expect(screen.queryByRole('button', { name: 'Ra quyết định' })).toBeNull()
})

test('retries a failed queue load', async () => {
  jest.mocked(needDecisionList).mockRejectedValueOnce(new Error('offline'))
  const screen = await renderScreen()
  await screen.findByText('Không thể tải danh sách được giao. Vui lòng thử lại.')
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByText('Figma')
})

test('keeps a group request out of the mobile need decision flow', async () => {
  const [queue, detail] = await Promise.all([jest.mocked(needDecisionList)(), jest.mocked(accessRequestGet)(id)])
  const queueData = queue.data.data
  const detailData = detail.data.data
  if (!queueData || !detailData || !('request' in detailData)) throw new Error('Missing fixtures')
  jest.mocked(needDecisionList).mockResolvedValue({
    ...queue,
    data: { ...queue.data, data: { ...queueData, items: [{ ...queueData.items[0], type: 'GROUP_GRANT' }] } }
  })
  jest.mocked(accessRequestGet).mockResolvedValue({
    ...detail,
    data: { ...detail.data, data: { request: { ...detailData.request, type: 'GROUP_GRANT' } } }
  })
  const screen = await renderDetail(id)
  await screen.findByText('Thiết kế')
  expect(screen.queryByRole('button', { name: 'Ra quyết định' })).toBeNull()
  expect(policyStepGet).not.toHaveBeenCalled()
})

test('sends a freshly approved paid request directly without reading the spend queue', async () => {
  const response = await jest.mocked(accessRequestGet)(id)
  if (!response.data.data || !('request' in response.data.data)) throw new Error('Expected request')
  const request = response.data.data.request
  jest.mocked(accessRequestNeedDecide).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'NEED.DECIDED',
      data: {
        request: {
          ...request,
          state: 'AWAITING_SPEND_SUBMISSION',
          needDecision: {
            decision: 'APPROVED',
            decidedBy: request.requester,
            deciderRole: 'MANAGER',
            reason: null,
            decidedAt: '2026-11-10T00:00:00Z'
          }
        }
      }
    }
  })
  mockSpendSuccess()
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  await confirmAndSend(screen)
  await fireEvent.press(await screen.findByRole('button', { name: 'Trình duyệt chi' }))
  await screen.findByText('Đã gửi người duyệt chi')
  expect(spendBatchSubmit).toHaveBeenCalledWith({ requestIds: [id] }, expect.anything())
  expect(spendBatchSubmit).toHaveBeenCalledTimes(1)
  expect(spendQueueList).not.toHaveBeenCalled()
})

test('finds the request identified by a spending reminder on a later page', async () => {
  mockSpendQueue([spendItem])
  const response = await jest.mocked(spendQueueList)()
  const data = response.data.data
  if (!data) throw new Error('Missing spending queue fixture')
  jest.mocked(spendQueueList).mockImplementation(async (params) => {
    const page = params?.page ?? 1
    return {
      ...response,
      data: {
        ...response.data,
        data: { ...data, items: page === 2 ? data.items : [], pagination: { ...data.pagination, page, totalPages: 2 } }
      }
    }
  })
  const screen = await renderWithClient(<SpendSubmissionReviewScreen requestId={id} />)
  await screen.findByText('Figma')
  expect(spendQueueList).toHaveBeenCalledWith({ page: 2, pageSize: 100 }, expect.anything())
})

test('confirms the server cross-check against all held plans and resends the original individual approval', async () => {
  const mismatch = (plans: string[]) => ({
    status: 422,
    info: {
      success: false,
      error: {
        code: 'POLICY.CROSS_CHECK_UNCONFIRMED',
        details: {
          mismatches: [
            {
              requestId: id,
              questionCode: '1.2-08',
              heldPlans: plans.map((planName) => ({ planName })),
              groupName: 'Design'
            }
          ]
        }
      }
    }
  })
  jest
    .mocked(accessRequestNeedDecide)
    .mockRejectedValueOnce(mismatch(['Team A', 'Team B']))
    .mockRejectedValueOnce(mismatch(['New plan']))
  const screen = await renderDecision(id)
  await screen.findByRole('header', { name: 'Figma' })
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt nhu cầu' }))
  await screen.findByText('Có (hệ thống kiểm tra)')
  await confirmAndSend(screen)
  await screen.findByText(/Team A, Team B/)
  const submit = screen.getByRole('button', { name: 'Gửi quyết định duyệt' })
  expect(submit).toBeDisabled()
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Vẫn duyệt' }))
  await fireEvent.press(submit)
  await screen.findByText(/New plan/)
  expect(screen.getByRole('button', { name: 'Gửi quyết định duyệt' })).toBeDisabled()
  const original = jest.mocked(accessRequestNeedDecide).mock.calls[0][1]
  expect(accessRequestNeedDecide).toHaveBeenCalledTimes(2)
  expect(accessRequestNeedDecide).toHaveBeenLastCalledWith(
    id,
    { ...original, confirmations: [{ requestId: id, questionCode: '1.2-08' }] },
    expect.anything()
  )
})

test('allows a Manager to confirm reclaim for one assigned seat after a No answer', async () => {
  const holder = { employeeId: id, employeeCode: 'E1', fullName: 'Manager An' }
  const application = { applicationId: id, applicationName: 'Figma' }
  const plan = { planId: id, planName: 'Pro' }
  jest.mocked(ghostSeatRecommendationGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'GHOST_SEAT.RECOMMENDATION',
      messageText: null,
      data: {
        recommendation: {
          id,
          group: 'G4',
          state: 'AWAITING_DECISION',
          closeReason: null,
          tier: 'REVIEW',
          confidenceLabel: 'INTERNAL_DATA',
          application,
          plan,
          subscriptionId: id,
          assignmentId: id,
          holder,
          freeSeats: null,
          countsTowardVacantCost: null,
          revocationTaskId: null,
          labels: { revocationUnderWay: false, terminatingUntil: false, holderLeft: false },
          canReclaim: false,
          confidence: 'HIGH',
          confidenceReasons: [],
          activityStatus: 'INACTIVE',
          inactiveDays: 90,
          lastActiveDate: '2026-08-01',
          activityAfterDecisionOn: null,
          usageLabels: [],
          potentialSaving: null,
          createdAt: '2026-11-09T00:00:00Z',
          evidence: {},
          holderLeftOn: null,
          terminatingUntil: null,
          closedAt: null,
          supersededById: null,
          createdRunId: id
        }
      }
    }
  })
  jest.mocked(ghostSeatQueueList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'GHOST_SEAT.QUEUE',
      messageText: null,
      data: {
        items: [
          {
            id,
            group: 'G4',
            tier: 'REVIEW',
            state: 'AWAITING_DECISION',
            holder,
            selfSeat: true,
            application,
            plan,
            decisionDueOn: null,
            overdue: false,
            returnReason: null,
            previousDecision: null,
            evidence: {},
            createdAt: '2026-11-09T00:00:00Z'
          }
        ],
        holderCount: 1,
        pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 }
      }
    }
  })
  jest.mocked(policyStepGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'POLICY.STEP',
      messageText: null,
      data: {
        policyCode: 'POL-MF5',
        policyVersionId: id,
        versionNumber: 1,
        step: {
          code: '5.4',
          title: 'Danh sách kiểm tra',
          checklist: [{ code: '5.4-01', text: 'Còn cần sử dụng?', check: 'PERSON' }]
        }
      }
    }
  })
  jest.mocked(ghostSeatDecisionCreate).mockResolvedValue({
    status: 201,
    headers: new Headers(),
    data: {
      success: true,
      message: 'GHOST_SEAT.DECIDED',
      messageText: null,
      data: {
        items: [
          {
            recommendationId: id,
            choice: 'RECLAIM',
            outcome: 'RECLAIM_DECIDED',
            revocationTaskId: id,
            notBefore: '2026-12-15',
            selfDecided: true
          }
        ]
      }
    }
  })
  const screen = await renderWithClient(<GhostSeatDecisionScreen recommendationId={id} />)
  await screen.findByText('Suất của bạn')
  await fireEvent.press(await screen.findByRole('button', { name: 'Không' }))
  expect(screen.queryByRole('radio', { name: 'Giữ' })).toBeNull()
  expect(screen.queryByRole('radio', { name: 'Miễn trừ' })).toBeNull()
  await fireEvent.press(screen.getByRole('radio', { name: 'Thu hồi' }))
  await fireEvent.changeText(screen.getByLabelText('Lý do (3–1000 ký tự)'), 'Không còn cần gói này.')
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định' }))
  expect(ghostSeatDecisionCreate).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận gửi' }))
  await screen.findByText(/Thu hồi từ/)
  expect(policyStepGet).toHaveBeenCalledWith('POL-MF5', '5.4', expect.anything())
  expect(ghostSeatDecisionCreate).toHaveBeenCalledTimes(1)
  expect(ghostSeatDecisionCreate).toHaveBeenCalledWith(
    {
      items: [{ recommendationId: id }],
      choice: 'RECLAIM',
      reason: 'Không còn cần gói này.',
      checklist: { policyVersionId: id, answers: [{ itemCode: '5.4-01', answer: 'NO' }] }
    },
    expect.anything()
  )
})
