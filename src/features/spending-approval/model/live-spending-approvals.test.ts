import { formatSpendDate, formatSpendMoney } from './live-spending-approvals'

test('formats only valid monetary amounts and calendar dates', () => {
  expect(formatSpendMoney({ amount: '1,000', currency: 'VND' }, 'en')).toBeUndefined()
  expect(formatSpendMoney({ amount: '1200', currency: 'XXX' }, 'en')).toBeDefined()
  expect(formatSpendDate('2024-02-31', 'en')).toBeUndefined()
})

test('preserves large and negative balances without rounding the amount', () => {
  expect(formatSpendMoney({ amount: '-9007199254740993', currency: 'VND' }, 'en')).toBe('-₫9,007,199,254,740,993')
  expect(formatSpendMoney({ amount: '9007199254740993.25', currency: 'USD' }, 'en')).toBe('$9,007,199,254,740,993.25')
})
