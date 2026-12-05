import { canReadBudgetView, formatBudgetMoney } from './budget-display'

it('keeps company version detail out of the Manager scope', () => {
  expect(canReadBudgetView('MANAGER', true, 'versions')).toBe(true)
  expect(canReadBudgetView('MANAGER', true, 'version')).toBe(false)
  expect(canReadBudgetView('MANAGER', false, 'review')).toBe(false)
  expect(canReadBudgetView('SPENDING_APPROVER', false, 'version')).toBe(true)
  expect(canReadBudgetView('EMPLOYEE', false, 'budget')).toBe(false)
})

it('distinguishes missing money from zero and preserves a negative balance', () => {
  expect(formatBudgetMoney(null, 'en')).toBeUndefined()
  expect(formatBudgetMoney({ amount: '0', currency: 'USD' }, 'en-US')).toBe('$0')
  expect(formatBudgetMoney({ amount: '-12.25', currency: 'USD' }, 'en-US')).toBe('-$12.25')
})
