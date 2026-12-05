import { apiErrorInfo } from '@/shared/api/api-error'

export type PolicyConfirmation = { requestId: string; questionCode: string; note?: string }
export type WithPolicyConfirmations<Body> = Body & { confirmations?: PolicyConfirmation[] }
export type PolicyMismatch = { confirmation: PolicyConfirmation; plans: string[]; groupName?: string }

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined
}

export function readPolicyCrossCheck(error: unknown, requestId: string): PolicyMismatch | undefined {
  const { status, code, details } = apiErrorInfo(error)
  const rows = record(details)?.mismatches
  if (status !== 422 || code !== 'POLICY.CROSS_CHECK_UNCONFIRMED' || !Array.isArray(rows) || rows.length !== 1) return
  const row = record(rows[0])
  if (
    row?.requestId !== requestId ||
    row.employeeId !== undefined ||
    typeof row.questionCode !== 'string' ||
    !row.questionCode
  )
    return

  const plans = Array.isArray(row.heldPlans)
    ? row.heldPlans.flatMap((plan: unknown) => {
        const name = record(plan)?.planName
        return typeof name === 'string' && name ? [name] : []
      })
    : []
  if (!plans.length && typeof row.heldPlanName === 'string' && row.heldPlanName) plans.push(row.heldPlanName)
  return {
    confirmation: { requestId, questionCode: row.questionCode },
    plans,
    groupName: typeof row.groupName === 'string' ? row.groupName : undefined
  }
}
