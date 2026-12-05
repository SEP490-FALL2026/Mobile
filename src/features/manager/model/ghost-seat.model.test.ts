import { formatMinorMoney, ghostDecisionChoices, validExemptionDate } from './ghost-seat.model'

test('formats VND and USD amounts supplied in minor units', () => {
  expect(formatMinorMoney('123456', 'USD', 'en-US')).toBe('$1,234.56')
  expect(formatMinorMoney('123456', 'VND', 'en-US')).toContain('123,456')
})

test('a No leaves only reclaim and respects seats that cannot be reclaimed', () => {
  expect(ghostDecisionChoices(true, true)).toEqual(['RECLAIM'])
  expect(ghostDecisionChoices(true, false)).toEqual([])
  expect(ghostDecisionChoices(false, false)).toEqual(['KEEP', 'EXEMPT'])
})

test('exemptions end after today, on a real date, no more than twelve months out', () => {
  expect(validExemptionDate('2027-02-28', '2026-03-01')).toBe(true)
  expect(validExemptionDate('2027-02-30', '2026-03-01')).toBe(false)
  expect(validExemptionDate('2026-03-01', '2026-03-01')).toBe(false)
  expect(validExemptionDate('2027-03-02', '2026-03-01')).toBe(false)
  expect(validExemptionDate('2025-02-28', '2024-02-29')).toBe(true)
})
