type Money = { amount: string; currency: string }

export function formatRequestMoney(value: Money, locale: string, fallback: string) {
  const valid = /^\d+(?:\.\d{1,6})?$/.test(value.amount) && /^[A-Z]{3}$/.test(value.currency)
  const digits = value.amount.replace(/[.]/g, '').replace(/^0+/, '')
  const amount = Number(value.amount)
  if (!valid || digits.length > 15 || !Number.isFinite(amount)) return fallback
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: value.currency,
    maximumFractionDigits: Math.max(2, value.amount.split('.')[1]?.length ?? 0)
  }).format(amount)
}

export function formatRequestDate(value: string, locale: string, fallback: string) {
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime())
    ? fallback
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}
