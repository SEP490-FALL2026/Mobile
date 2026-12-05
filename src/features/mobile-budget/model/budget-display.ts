export type BudgetView = 'budget' | 'review' | 'versions' | 'period' | 'version' | 'center'

export function budgetView(value: string | undefined): BudgetView {
  switch (value) {
    case 'review':
    case 'versions':
    case 'period':
    case 'version':
    case 'center':
      return value
    default:
      return 'budget'
  }
}

export { formatApiMoney as formatBudgetMoney } from '@/shared/lib/format-api-money'

export function canReadBudgetView(role: string | undefined, managerScope: boolean, view: BudgetView) {
  return role === 'SPENDING_APPROVER' || (role === 'MANAGER' && managerScope && view !== 'version' && view !== 'center')
}
