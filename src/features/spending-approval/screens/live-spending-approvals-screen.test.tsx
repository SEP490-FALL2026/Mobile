import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { Alert, BackHandler, Platform } from 'react-native'

import {
  LiveSpendingApprovalsScreen,
  SpendingApprovalDetailScreen,
  SpendingDecisionScreen
} from '@/features/spending-approval'
import {
  accessRequestLineList,
  spendApprovalLineDecide
} from '@/shared/api/generated/api/group-requests/group-requests'
import { policyStepGet } from '@/shared/api/generated/api/policies/policies'
import {
  spendApprovalDecide,
  spendApprovalGet,
  spendApprovalList
} from '@/shared/api/generated/api/spend-approvals/spend-approvals'
import type { PolicyStepGet200 } from '@/shared/api/generated/contracts/policies'
import type {
  AccessRequestLineList200,
  LinesResponseDtoDataItemsItem,
  SpendApprovalLineDecide200
} from '@/shared/api/generated/contracts/group-requests'
import type { SpendApprovalDecide200, SpendApprovalGet200 } from '@/shared/api/generated/contracts/spend-approvals'
import { setAppLanguage } from '@/shared/i18n/i18n'
import { accessRequestGet } from '@/shared/api/generated/api/access-requests/access-requests'

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: jest.fn(() => false)
}
const mockPreventRemove = jest.fn()
const mockAlert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
let mockFocused = true
const mockRedirect = jest.fn()
const mockSession = {
  state: 'authenticated' as 'authenticated' | 'anonymous' | 'loading',
  read: <T,>(operation: (token: string) => Promise<T>) => operation('test-token'),
  write: <T,>(operation: (token: string) => Promise<T>) => operation('test-token')
}
const mockProfile = {
  data: {
    roles: ['SPENDING_APPROVER'],
    employee: { fullName: 'Alex Nguyen', department: { name: 'Engineering' } }
  },
  isError: false,
  refetch: jest.fn()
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
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      if (mockFocused) return callback()
    }, [callback])
}))
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  usePreventRemove: (prevent: boolean) => mockPreventRemove(prevent)
}))
jest.mock('@/shared/api/session-context', () => ({ useSession: () => mockSession }))
jest.mock('@/shared/api/use-account-profile', () => ({ useAccountProfile: () => mockProfile }))
jest.mock('@/shared/api/generated/api/spend-approvals/spend-approvals', () => ({
  spendApprovalList: jest.fn(),
  spendApprovalGet: jest.fn(),
  spendApprovalDecide: jest.fn()
}))
jest.mock('@/shared/api/generated/api/group-requests/group-requests', () => ({
  accessRequestLineList: jest.fn(),
  spendApprovalLineDecide: jest.fn()
}))
jest.mock('@/shared/api/generated/api/policies/policies', () => ({ policyStepGet: jest.fn() }))
jest.mock('@/shared/api/generated/api/access-requests/access-requests', () => ({ accessRequestGet: jest.fn() }))

function makeApprovalDetail(lineCount = 1, group = lineCount > 1): SpendApprovalGet200 {
  return {
    success: true,
    messageText: null,
    message: 'SPEND_APPROVAL.FETCHED',
    data: {
      spendApproval: {
        routing: { mode: 'VIA_HEAD', oneStepReason: null },
        requestId: '01234567-89ab-cdef-0123-456789abcdef',
        step: {
          id: '11234567-89ab-cdef-0123-456789abcdef',
          state: 'PENDING',
          waitingReason: null,
          assignee: null,
          openedAt: '2026-11-18T00:00:00.000Z',
          decidedAt: null,
          slaWorkingDays: 5
        },
        request: {
          state: 'AWAITING_SPEND_APPROVAL',
          plan: null,
          softwareName: 'Live app',
          requester: {
            employeeId: '21234567-89ab-cdef-0123-456789abcdef',
            employeeCode: 'E-1',
            fullName: 'Requester'
          },
          beneficiary: group
            ? null
            : {
                employeeId: '51234567-89ab-cdef-0123-456789abcdef',
                employeeCode: 'E-2',
                fullName: 'Beneficiary'
              },
          lineCount,
          costCenter: { id: '31234567-89ab-cdef-0123-456789abcdef', code: 'CC-1' },
          businessReason: 'Test request reason',
          termMonths: 6,
          expectedEndDate: '2027-05-01',
          budgetYear: 2026
        },
        need: null,
        cost: null,
        termCost: null,
        assessment: null,
        decision: null,
        budgetSnapshot: null,
        nextYearBudget: null,
        annualVendorAmount: null
      }
    }
  }
}

function returnedApproval(detail: SpendApprovalGet200): SpendApprovalGet200 {
  if (!detail.data) throw new Error('Missing test approval')
  const approval = detail.data.spendApproval
  return {
    ...detail,
    data: {
      spendApproval: {
        ...approval,
        step: { ...approval.step, state: 'CLOSED' },
        request: { ...approval.request, state: 'AWAITING_SPEND_SUBMISSION' },
        decision: null
      }
    }
  }
}

function makeWaitingLine(employeeId: string, fullName: string): LinesResponseDtoDataItemsItem {
  return {
    employee: { employeeId, employeeCode: employeeId, fullName },
    position: 1,
    state: 'NEED_CONFIRMED',
    needStep: { id: 'step-1', state: 'APPROVED', assignee: null },
    expectedEndDate: null,
    needDecision: null,
    spendDecision: null,
    cost: null,
    share: null,
    endedAt: null,
    endedBy: null,
    endReason: null,
    cancelCause: null
  }
}

function renderWithClient(element: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } }
  })
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>)
}

const renderScreen = () => renderWithClient(<LiveSpendingApprovalsScreen />)
const renderDetail = (requestId: string) => renderWithClient(<SpendingApprovalDetailScreen requestId={requestId} />)
const renderDecision = (requestId: string) => renderWithClient(<SpendingDecisionScreen requestId={requestId} />)

test.each([
  ['Duyệt', 'APPROVE', 'Duyệt khoản chi này?'],
  ['Từ chối', 'REJECT', 'Từ chối khoản chi này?'],
  ['Trả về trưởng bộ phận', 'RETURN', 'Trả về yêu cầu này?']
])('requires popup confirmation before the spending approver sends %s', async (label, outcome, title) => {
  jest.mocked(spendApprovalDecide).mockImplementation(() => new Promise(() => undefined))
  const requestId = '01234567-89ab-cdef-0123-456789abcdef'
  const screen = await renderDecision(requestId)
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: label }))
  if (outcome !== 'APPROVE')
    await fireEvent.changeText(
      screen.getByLabelText('Lý do (bắt buộc trừ khi checklist có câu trả lời Không)'),
      'Cần xem lại.'
    )
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định riêng lẻ' }))
  expect(spendApprovalDecide).not.toHaveBeenCalled()
  screen.getByText(title)
  await fireEvent.press(screen.getByRole('button', { name: 'Kiểm tra lại' }))
  expect(spendApprovalDecide).not.toHaveBeenCalled()
  if (outcome !== 'APPROVE') screen.getByDisplayValue('Cần xem lại.')
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định riêng lẻ' }))
  const send = screen.getByRole('button', { name: 'Xác nhận gửi' })
  await fireEvent.press(send)
  await fireEvent.press(send)
  await waitFor(() => expect(spendApprovalDecide).toHaveBeenCalledTimes(1))
  expect(spendApprovalDecide).toHaveBeenCalledWith(
    requestId,
    expect.objectContaining({ decision: outcome }),
    expect.anything()
  )
})

async function confirmAndSend(screen: Awaited<ReturnType<typeof renderDecision>>) {
  await fireEvent.press(screen.getByRole('button', { name: 'Xác nhận quyết định riêng lẻ' }))
  const send = screen.queryByRole('button', { name: 'Xác nhận gửi' })
  if (send) await fireEvent.press(send)
}

beforeEach(async () => {
  jest.clearAllMocks()
  mockFocused = true
  jest.mocked(accessRequestGet).mockResolvedValue({
    data: { data: { request: { id: '01234567-89ab-cdef-0123-456789abcdef', ticketRef: null, latestReply: null } } }
  } as never)
  await setAppLanguage('vi', false)
  mockSession.state = 'authenticated'
  mockProfile.data.roles = ['SPENDING_APPROVER']
  jest.mocked(spendApprovalList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'SPEND_APPROVAL.LISTED',
      data: {
        items: [
          {
            routing: { mode: 'VIA_HEAD', oneStepReason: null },
            requestId: '01234567-89ab-cdef-0123-456789abcdef',
            stepId: '11234567-89ab-cdef-0123-456789abcdef',
            stepKind: 'SPEND_APPROVAL',
            ticketRef: null,
            openedAt: '2026-11-18T00:00:00.000Z',
            slaWorkingDays: 5,
            dueOn: '2026-11-25',
            plan: null,
            softwareName: 'Live app',
            requester: {
              employeeId: '21234567-89ab-cdef-0123-456789abcdef',
              employeeCode: 'E-1',
              fullName: 'Requester'
            },
            beneficiary: {
              employeeId: '51234567-89ab-cdef-0123-456789abcdef',
              employeeCode: 'E-2',
              fullName: 'Beneficiary'
            },
            lineCount: 1,
            costCenter: { id: '31234567-89ab-cdef-0123-456789abcdef', code: 'CC-1' },
            amount: { amount: '1200', currency: 'VND' },
            primaryCode: 'CLOSED_OR_EXPIRED_BUDGET_PERIOD',
            outcome: 'BLOCKED',
            nextYearBudget: null,
            batchId: null
          }
        ],
        pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 }
      }
    }
  })

  const approvalDetail = makeApprovalDetail()
  jest.mocked(spendApprovalGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: approvalDetail
  })

  const policy: PolicyStepGet200 = {
    success: true,
    messageText: null,
    message: 'POLICY.STEP',
    data: {
      policyCode: 'POL-MF1',
      policyVersionId: '41234567-89ab-cdef-0123-456789abcdef',
      versionNumber: 1,
      step: {
        code: '1.7',
        title: 'Duyệt chi',
        checklist: [{ code: '1.7-01', text: 'Checklist question', check: 'PERSON' }]
      }
    }
  }
  jest.mocked(policyStepGet).mockResolvedValue({ status: 200, headers: new Headers(), data: policy })
  jest.mocked(spendApprovalDecide).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      ...approvalDetail,
      data: {
        spendApproval: {
          ...approvalDetail.data!.spendApproval,
          step: { ...approvalDetail.data!.spendApproval.step, state: 'APPROVED' },
          request: { ...approvalDetail.data!.spendApproval.request, state: 'AWAITING_EXECUTION' },
          decision: {
            decision: 'APPROVED',
            reason: null,
            decidedAt: '2026-11-18T00:00:00.000Z',
            decidedBy: {
              employeeId: '21234567-89ab-cdef-0123-456789abcdef',
              employeeCode: 'E-1',
              fullName: 'Requester'
            }
          }
        }
      }
    } satisfies SpendApprovalDecide200
  })
})

test('shows a ticket item and the latest head reply before a spending decision', async () => {
  jest.mocked(accessRequestGet).mockResolvedValue({
    data: {
      data: {
        request: {
          id: '01234567-89ab-cdef-0123-456789abcdef',
          ticketRef: { id: 'private-ticket', position: 2, itemCount: 3 },
          latestReply: {
            kind: 'HEAD_RESUBMISSION',
            note: 'Đã làm rõ khoản chi cho dự án.',
            author: { id: 'private-head', name: 'Bình' },
            createdAt: '2026-11-30T08:00:00Z'
          }
        }
      }
    }
  } as never)
  const screen = await renderDetail('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Mục 2/3 của phiếu')
  screen.getByText('Đã làm rõ khoản chi cho dự án.')
  screen.getByText('Trưởng phòng đã bổ sung')
  expect(screen.queryByText(/private-/)).toBeNull()
})

test('waits for the latest reply before opening a spending decision and offers recovery after a failed read', async () => {
  jest.mocked(accessRequestGet).mockRejectedValue(new Error('Network unavailable'))
  const screen = await renderDetail('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Chưa tải được ghi chú trả lời mới nhất.')
  expect(screen.getByRole('button', { name: 'Ra quyết định' })).toBeDisabled()
  await fireEvent.press(screen.getByRole('button', { name: 'Ra quyết định' }))
  expect(mockRouter.push).not.toHaveBeenCalled()
  jest.mocked(accessRequestGet).mockResolvedValue({
    data: { data: { request: { id: '01234567-89ab-cdef-0123-456789abcdef', latestReply: null, ticketRef: null } } }
  } as never)
  await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Ra quyết định' })).toBeEnabled())
})

test('keeps the decision button disabled while the reply request is pending', async () => {
  let finish!: (value: Awaited<ReturnType<typeof accessRequestGet>>) => void
  jest.mocked(accessRequestGet).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const screen = await renderDetail('01234567-89ab-cdef-0123-456789abcdef')
  await waitFor(() => expect(accessRequestGet).toHaveBeenCalled())
  expect(screen.getByRole('button', { name: 'Ra quyết định' })).toBeDisabled()
  await act(() =>
    finish({
      data: { data: { request: { id: '01234567-89ab-cdef-0123-456789abcdef', latestReply: null, ticketRef: null } } }
    } as never)
  )
  await waitFor(() => expect(screen.getByRole('button', { name: 'Ra quyết định' })).toBeEnabled())
})

test('renders work returned by the live queue with an accessible request action', async () => {
  const screen = await renderScreen()
  await screen.findByRole('button', { name: 'Xem Live app do Requester yêu cầu' })

  screen.getByText('Live app')
  screen.getByText('Người yêu cầu: Requester')
  screen.getByText('Kỳ ngân sách đã đóng hoặc hết hạn')
  expect(jest.mocked(spendApprovalList)).toHaveBeenCalled()

  await fireEvent.press(screen.getByRole('button', { name: 'Xem Live app do Requester yêu cầu' }))
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/spending-approvals/[requestId]',
    params: { requestId: '01234567-89ab-cdef-0123-456789abcdef' }
  })
  expect(spendApprovalGet).not.toHaveBeenCalled()
})

test('shows a request only after finding it in the assigned queue, then opens the decision screen', async () => {
  const screen = await renderDetail('01234567-89ab-cdef-0123-456789abcdef')

  await screen.findByRole('header', { name: 'Live app' })
  expect(screen.getAllByRole('button', { name: 'Quay lại' })).toHaveLength(1)
  expect(screen.queryByText('Checklist question')).toBeNull()
  expect(screen.queryByText(/Nhà cung cấp thu tới/)).toBeNull()
  expect(screen.queryByText(/01234567-89ab/)).toBeNull()
  await fireEvent.press(screen.getByRole('button', { name: 'Ra quyết định' }))
  expect(mockRouter.push).toHaveBeenCalledWith({
    pathname: '/spending-approvals/[requestId]/decide',
    params: { requestId: '01234567-89ab-cdef-0123-456789abcdef' }
  })
  expect(spendApprovalDecide).not.toHaveBeenCalled()
})

test('shows the estimated vendor charge until renewal when provided', async () => {
  const detail = makeApprovalDetail()
  if (!detail.data) throw new Error('Missing test approval')
  const approval = {
    ...detail.data.spendApproval,
    vendorChargeUntilRenewal: {
      until: '2027-05-01',
      amount: { amount: '1200000', currency: 'VND' },
      mode: 'ONE_OFF' as const
    }
  }
  jest.mocked(spendApprovalGet).mockResolvedValueOnce({
    status: 200,
    headers: new Headers(),
    data: { ...detail, data: { spendApproval: approval } }
  })
  const screen = await renderDetail('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText(/Nhà cung cấp thu tới.*1\.200\.000/)
})

test('does not load a request that is not in the assigned queue', async () => {
  const screen = await renderDetail('99999999-89ab-cdef-0123-456789abcdef')

  await waitFor(() =>
    expect(mockAlert).toHaveBeenCalledWith(
      expect.any(String),
      'Mục này không còn được giao cho bạn hoặc không thể xử lý trên ứng dụng.',
      expect.any(Array)
    )
  )
  expect(mockRouter.replace).toHaveBeenCalledWith('/spending-approvals')
  expect(spendApprovalGet).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Ra quyết định' })).toBeNull()
})

test('does not interrupt another screen when an inactive detail loses its assignment', async () => {
  mockFocused = false
  const screen = await renderDetail('99999999-89ab-cdef-0123-456789abcdef')
  await waitFor(() => expect(screen.toJSON()).toBeNull())
  expect(spendApprovalList).toHaveBeenCalled()
  expect(mockAlert).not.toHaveBeenCalled()
  expect(mockRouter.back).not.toHaveBeenCalled()
  expect(mockRouter.replace).not.toHaveBeenCalled()
})

test('returns to the queue with Done after a successful decision', async () => {
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt' }))
  await confirmAndSend(screen)
  await screen.findByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')
  await fireEvent.press(screen.getByRole('button', { name: 'Xong' }))
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/spending-approvals')
})

test('redirects accounts without the Spending Approver role to Home', async () => {
  mockProfile.data.roles = ['EMPLOYEE']
  await renderScreen()

  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/home'))
  expect(spendApprovalList).not.toHaveBeenCalled()
})

test('blocks approval after a No answer', async () => {
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')

  await screen.findByText('Checklist question')
  const approve = screen.getByRole('button', { name: 'Duyệt' })
  expect(approve.props.accessibilityState?.disabled).toBeFalsy()
  await fireEvent.press(screen.getByRole('button', { name: 'Không' }))

  expect(screen.getByRole('button', { name: 'Duyệt' }).props.accessibilityState?.disabled).toBe(true)
  screen.getByText('Câu trả lời Không chặn phê duyệt. Bạn có thể từ chối hoặc trả về yêu cầu.')
  expect(spendApprovalGet).toHaveBeenCalledWith('01234567-89ab-cdef-0123-456789abcdef', expect.anything())
  expect(spendApprovalDecide).not.toHaveBeenCalled()
})

test('returns every waiting group line in one confirmed decision', async () => {
  const requestId = '01234567-89ab-cdef-0123-456789abcdef'
  const approvalDetail = makeApprovalDetail(2)
  const lines = [makeWaitingLine('employee-1', 'Employee One'), makeWaitingLine('employee-2', 'Employee Two')]
  jest.mocked(spendApprovalGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: approvalDetail
  })
  const lineResponse: AccessRequestLineList200 = {
    success: true,
    messageText: null,
    message: 'ACCESS_REQUEST.LINES',
    data: { items: lines, pagination: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 } }
  }
  jest.mocked(accessRequestLineList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: lineResponse
  })
  jest.mocked(spendApprovalLineDecide).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: returnedApproval(approvalDetail) satisfies SpendApprovalLineDecide200
  })

  const screen = await renderDecision(requestId)
  await screen.findByText('Employee One')
  await screen.findByText('Employee Two')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Trả về trưởng bộ phận' }))
  await fireEvent.changeText(
    screen.getByLabelText('Lý do (bắt buộc trừ khi checklist có câu trả lời Không)'),
    'Budget review required'
  )
  await confirmAndSend(screen)

  await waitFor(() =>
    expect(spendApprovalLineDecide).toHaveBeenCalledWith(
      requestId,
      {
        lines: [
          { employeeId: 'employee-1', decision: 'RETURN', reason: 'Budget review required' },
          { employeeId: 'employee-2', decision: 'RETURN', reason: 'Budget review required' }
        ],
        checklist: {
          policyVersionId: '41234567-89ab-cdef-0123-456789abcdef',
          answers: [{ itemCode: '1.7-01', answer: 'YES' }]
        }
      },
      expect.anything()
    )
  )
  expect(spendApprovalDecide).not.toHaveBeenCalled()
  await screen.findByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')
})

test('uses the group endpoint when only one person remains in a group', async () => {
  const requestId = '01234567-89ab-cdef-0123-456789abcdef'
  const approvalDetail = makeApprovalDetail(1, true)
  jest.mocked(spendApprovalGet).mockResolvedValue({ status: 200, headers: new Headers(), data: approvalDetail })
  jest.mocked(accessRequestLineList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'ACCESS_REQUEST.LINES',
      data: {
        items: [makeWaitingLine('employee-1', 'Employee One')],
        pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 }
      }
    }
  })
  jest.mocked(spendApprovalLineDecide).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: returnedApproval(approvalDetail)
  })

  const screen = await renderDecision(requestId)
  await screen.findByText('Employee One')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Trả về trưởng bộ phận' }))
  await fireEvent.changeText(
    screen.getByLabelText('Lý do (bắt buộc trừ khi checklist có câu trả lời Không)'),
    'Needs review'
  )
  await confirmAndSend(screen)
  await waitFor(() =>
    expect(spendApprovalLineDecide).toHaveBeenCalledWith(
      requestId,
      expect.objectContaining({ lines: [{ employeeId: 'employee-1', decision: 'RETURN', reason: 'Needs review' }] }),
      expect.anything()
    )
  )
  expect(spendApprovalDecide).not.toHaveBeenCalled()
  await screen.findByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')
})

test('does not report a group approval as successful when its request state is inconsistent', async () => {
  const detail = makeApprovalDetail(1, true)
  if (!detail.data) throw new Error('Missing test approval')
  const approval = detail.data.spendApproval
  jest.mocked(spendApprovalGet).mockResolvedValue({ status: 200, headers: new Headers(), data: detail })
  jest.mocked(accessRequestLineList).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      messageText: null,
      message: 'ACCESS_REQUEST.LINES',
      data: {
        items: [makeWaitingLine('employee-1', 'Employee One')],
        pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 }
      }
    }
  })
  jest.mocked(spendApprovalLineDecide).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      ...detail,
      data: {
        spendApproval: {
          ...approval,
          step: { ...approval.step, state: 'APPROVED' },
          decision: {
            decision: 'APPROVED',
            reason: null,
            decidedAt: '2026-11-18T00:00:00.000Z',
            decidedBy: approval.request.requester
          }
        }
      }
    }
  })
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Employee One')
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với các quyết định riêng lẻ' }))
  await confirmAndSend(screen)
  await screen.findByText('Máy chủ chưa xác nhận kết quả. Không thử gửi lại; hãy tải hàng đợi và kiểm tra trạng thái.')
  expect(spendApprovalLineDecide).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')).toBeNull()
})

test('confirms a returned individual request without a spend decision record', async () => {
  const requestId = '01234567-89ab-cdef-0123-456789abcdef'
  jest.mocked(spendApprovalDecide).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: returnedApproval(makeApprovalDetail())
  })
  const screen = await renderDecision(requestId)
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Trả về trưởng bộ phận' }))
  await fireEvent.changeText(
    screen.getByLabelText('Lý do (bắt buộc trừ khi checklist có câu trả lời Không)'),
    'Needs review'
  )
  await confirmAndSend(screen)
  await screen.findByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')
  expect(spendApprovalDecide).toHaveBeenCalledTimes(1)
})

test('returns a one-step request to its requester', async () => {
  const detail = makeApprovalDetail()
  if (!detail.data) throw new Error('Missing test approval')
  const approval = detail.data.spendApproval
  approval.routing = { mode: 'ONE_STEP', oneStepReason: 'REQUESTER_IS_HEAD' }
  const returned = returnedApproval(detail)
  if (!returned.data) throw new Error('Missing returned approval')
  returned.data.spendApproval.request.state = 'AWAITING_REQUESTER_REVISION'
  jest.mocked(spendApprovalGet).mockResolvedValue({ status: 200, headers: new Headers(), data: detail })
  jest.mocked(spendApprovalDecide).mockResolvedValue({ status: 200, headers: new Headers(), data: returned })
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Trả về người yêu cầu' }))
  await fireEvent.changeText(
    screen.getByLabelText('Lý do (bắt buộc trừ khi checklist có câu trả lời Không)'),
    'Needs review'
  )
  await confirmAndSend(screen)
  await screen.findByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')
})

test('requires a different verified policy version before a manual retry', async () => {
  jest.mocked(spendApprovalDecide).mockRejectedValueOnce({
    status: 409,
    info: { error: { code: 'POLICY.VERSION_CHANGED' } }
  })
  const policy = await jest.mocked(policyStepGet)('POL-MF1', '1.7')
  if (!policy.data.data) throw new Error('Missing test policy')
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt' }))
  await confirmAndSend(screen)
  await screen.findByText('Chính sách đã thay đổi trước khi ghi nhận quyết định. Tải checklist hiện tại và xem lại.')
  await fireEvent.press(screen.getByRole('button', { name: 'Tải lại chính sách và yêu cầu hiện tại' }))
  await screen.findByText('Không thể xác minh chính sách hoặc yêu cầu được giao. Hãy tải lại hoặc về hàng đợi.')
  expect(spendApprovalDecide).toHaveBeenCalledTimes(1)

  jest.mocked(policyStepGet).mockResolvedValue({
    ...policy,
    data: {
      ...policy.data,
      data: { ...policy.data.data, policyVersionId: '51234567-89ab-cdef-0123-456789abcdef' }
    }
  })
  await fireEvent.press(screen.getByRole('button', { name: 'Tải lại chính sách và yêu cầu hiện tại' }))
  await screen.findByText('Checklist question')
  expect(screen.getByRole('button', { name: 'Xác nhận quyết định riêng lẻ' }).props.accessibilityState.disabled).toBe(
    true
  )
  expect(spendApprovalDecide).toHaveBeenCalledTimes(1)
})

test.each([
  [
    409,
    'Máy chủ đã kiểm tra lại ngân sách và trả yêu cầu về người gửi hoặc trưởng bộ phận. Chưa có quyết định nào được ghi nhận.'
  ],
  [500, 'Máy chủ chưa xác nhận kết quả. Không thử gửi lại; hãy tải hàng đợi và kiểm tra trạng thái.']
])('uses HTTP status %i to distinguish a confirmed return from an uncertain failure', async (status, message) => {
  jest.mocked(spendApprovalDecide).mockRejectedValueOnce({
    status,
    info: { error: { code: 'SPEND.RECHECKED_RETURNED_TO_HEAD' } }
  })
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt' }))
  await confirmAndSend(screen)
  await screen.findByText(message)
  expect(spendApprovalDecide).toHaveBeenCalledTimes(1)
})

test('locks navigation while a decision is in flight and never reports an inconsistent response as success', async () => {
  let resolveDecision: (value: Awaited<ReturnType<typeof spendApprovalDecide>>) => void = () => {
    throw new Error('Decision was not started')
  }
  jest.mocked(spendApprovalDecide).mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveDecision = resolve
      })
  )
  const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
  await screen.findByText('Checklist question')
  await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Duyệt' }))
  await confirmAndSend(screen)
  await waitFor(() => {
    expect(spendApprovalDecide).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Quay lại' }).props.accessibilityState.disabled).toBe(true)
    expect(mockPreventRemove).toHaveBeenLastCalledWith(true)
  })
  await act(() => resolveDecision({ status: 200, headers: new Headers(), data: makeApprovalDetail() }))
  await screen.findByText('Máy chủ chưa xác nhận kết quả. Không thử gửi lại; hãy tải hàng đợi và kiểm tra trạng thái.')
  expect(screen.queryByText('Đã gửi quyết định. Hàng đợi sẽ được tải lại.')).toBeNull()
  expect(spendApprovalDecide).toHaveBeenCalledTimes(1)
})

test('blocks Android system exit on the last route while a decision is in flight', async () => {
  const previousPlatform = Platform.OS
  Platform.OS = 'android'
  let back: () => boolean | null | undefined = () => false
  const subscription = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    back = handler
    return { remove: jest.fn() }
  })
  let resolveDecision: (value: Awaited<ReturnType<typeof spendApprovalDecide>>) => void = () => {
    throw new Error('Decision was not started')
  }
  jest.mocked(spendApprovalDecide).mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveDecision = resolve
      })
  )
  try {
    const screen = await renderDecision('01234567-89ab-cdef-0123-456789abcdef')
    await screen.findByText('Checklist question')
    expect(back()).toBe(false)
    await fireEvent.press(screen.getByRole('button', { name: 'Có' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Duyệt' }))
    await confirmAndSend(screen)
    await waitFor(() => expect(back()).toBe(true))
    await act(() => resolveDecision({ status: 200, headers: new Headers(), data: makeApprovalDetail() }))
    await screen.findByText(
      'Máy chủ chưa xác nhận kết quả. Không thử gửi lại; hãy tải hàng đợi và kiểm tra trạng thái.'
    )
    await waitFor(() => expect(back()).toBe(false))
    screen.unmount()
  } finally {
    subscription.mockRestore()
    Platform.OS = previousPlatform
  }
})
