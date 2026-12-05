import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react-native'

import { budgetVersionGet } from '@/shared/api/generated/api/budget-versions/budget-versions'
import { setAppLanguage } from '@/shared/i18n/i18n'

import { MobileBudgetScreen } from './mobile-budget-screen'

const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
let mockRole = 'MANAGER'
const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn() }
const mockProfile = {
  isError: false,
  isPending: false,
  refetch: jest.fn(),
  get data() {
    return { roles: [mockRole], managerScope: mockRole === 'MANAGER' ? { departmentId: id } : null }
  }
}

jest.mock('expo-router', () => ({ useRouter: () => mockRouter, Redirect: () => null }))
jest.mock('@/shared/api/use-account-profile', () => ({ useAccountProfile: () => mockProfile }))
jest.mock('@/shared/api/session-context', () => ({
  useSession: () => ({
    state: 'authenticated',
    read: (operation: (token: string) => unknown) => operation('test-token')
  })
}))
jest.mock('@/shared/api/generated/api/budget-versions/budget-versions', () => ({
  budgetVersionGet: jest.fn(),
  budgetVersionList: jest.fn()
}))

function renderVersion() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <MobileBudgetScreen view='version' id={id} />
    </QueryClientProvider>
  )
}

beforeEach(async () => {
  jest.clearAllMocks()
  await setAppLanguage('en', false)
})

it('does not call the company version endpoint from a Manager deep link', async () => {
  mockRole = 'MANAGER'
  const screen = await renderVersion()
  await screen.findByText('This budget view is unavailable for your account.')
  expect(budgetVersionGet).not.toHaveBeenCalled()
})

it('opens a Spending Approver budget version as a read-only view', async () => {
  mockRole = 'SPENDING_APPROVER'
  jest.mocked(budgetVersionGet).mockResolvedValue({
    status: 200,
    headers: new Headers(),
    data: {
      success: true,
      message: 'BUDGET.VERSION',
      messageText: null,
      data: {
        version: {
          id,
          costCenter: { id, name: 'Engineering', code: 'ENG' },
          year: 2026,
          number: 2,
          state: 'APPROVED_AWAITING_ISSUE',
          proposalId: null,
          rejectedPredecessorId: null,
          base: { amount: '100', currency: 'USD' },
          reserve: { amount: '10', currency: 'USD' },
          total: { amount: '110', currency: 'USD' },
          baseReason: null,
          reserveReason: null,
          reservePercent: 10,
          origin: 'PROPOSAL',
          reason: null,
          carriedOverNextYear: { amount: '0', currency: 'USD' },
          belowCarriedOver: false,
          carriedOverShortfall: { amount: '0', currency: 'USD' },
          noProposalSubmitted: false,
          waitingReason: null,
          decision: null,
          createdBy: { employeeId: id, employeeCode: 'E1', fullName: 'Finance' },
          createdAt: '2026-12-04T08:00:00Z',
          sentAt: '2026-12-04T08:00:00Z',
          detachedAt: null,
          neverCurrent: false,
          expiredAt: null
        }
      }
    }
  })
  const screen = await renderVersion()
  await screen.findByText('Approved, awaiting issuance')
  screen.getByText('Decide this version in the web app.')
  expect(screen.queryByRole('button', { name: /approve|reject/i })).toBeNull()
  expect(budgetVersionGet).toHaveBeenCalledWith(
    id,
    expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } })
  )
})
