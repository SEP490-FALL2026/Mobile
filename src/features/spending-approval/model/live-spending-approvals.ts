export type SpendDecision = 'APPROVE' | 'REJECT' | 'RETURN'

export { formatApiMoney as formatSpendMoney } from '@/shared/lib/format-api-money'

export function formatSpendDate(value: string | null | undefined, locale: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? undefined
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

export function formatSpendTimestamp(value: string | null | undefined, locale: string) {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : undefined
}

export function spendDecisionErrorCode(error: unknown) {
  if (typeof error !== 'object' || error === null || !('info' in error)) return undefined
  const info = error.info
  if (typeof info !== 'object' || info === null || !('error' in info)) return undefined
  const detail = info.error
  return typeof detail === 'object' && detail !== null && 'code' in detail && typeof detail.code === 'string'
    ? detail.code
    : undefined
}

export function filterSpendApprovals<
  T extends {
    plan: { applicationName: string; planName: string } | null
    requestId: string
    requester: { fullName: string }
    costCenter: { code: string }
  }
>(items: T[], search: string) {
  const query = search.trim().toLocaleLowerCase()
  if (!query) return items
  return items.filter((item) =>
    [item.requestId, item.plan?.applicationName, item.plan?.planName, item.requester.fullName, item.costCenter.code]
      .filter((value): value is string => !!value)
      .some((value) => value.toLocaleLowerCase().includes(query))
  )
}
