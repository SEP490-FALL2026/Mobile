import type { GhostSeatDecisionBodyDtoChoice } from '@/shared/api/generated/contracts/ghost-seats'

export function ghostDecisionChoices(hasNo: boolean, canReclaim: boolean): GhostSeatDecisionBodyDtoChoice[] {
  const choices: GhostSeatDecisionBodyDtoChoice[] = hasNo ? [] : ['KEEP', 'EXEMPT']
  if (canReclaim) choices.push('RECLAIM')
  return choices
}

export function formatMinorMoney(amount: string | null, currency: string | null, locale: string) {
  if (!amount || !currency || !/^\d+$/.test(amount) || !/^[A-Z]{3}$/.test(currency)) return
  const formatter = new Intl.NumberFormat(locale, { style: 'currency', currency })
  const minor = Number(amount)
  if (!Number.isSafeInteger(minor)) return
  return formatter.format(minor / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 0))
}

export function formatGhostDate(value: string | null | undefined, locale: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return
  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

export function validExemptionDate(value: string, today: string) {
  if (!formatGhostDate(value, 'en') || value <= today) return false
  const [year, month, day] = today.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate()
  const maximum = `${year + 1}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
  return value <= maximum
}

export function ghostBusinessDate() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date())
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value).join('-')
}
