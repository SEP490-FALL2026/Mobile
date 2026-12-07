import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { apiErrorInfo } from '@/shared/api/api-error'
import { assertDepartmentSoftware } from '@/shared/api/department-software'
import { accessRequestRenewalSubmit } from '@/shared/api/generated/api/access-requests/access-requests'
import {
  returnRequestGet,
  returnRequestList,
  returnRequestSubmit
} from '@/shared/api/generated/api/return-requests/return-requests'
import { useSession } from '@/shared/api/session-context'
import { isUuid } from '@/shared/lib/is-uuid'

type ActionInput =
  | {
      action: 'renew'
      reason: string
      term: { extensionMonths: number } | { longTerm: true }
      departmentPlan?: { applicationId: string; planId: string }
    }
  | { action: 'return'; reason: string; fromRequestId?: string }

const renewalWindowKey = (assignmentId: string) => ['session', 'renewal-window', assignmentId]

export function useRenewalOpening(assignmentId: string) {
  const window = useQuery<string>({ queryKey: renewalWindowKey(assignmentId), queryFn: skipToken, gcTime: Infinity })
  if (!window.data || window.data <= new Date().toISOString().slice(0, 10)) return undefined
  const date = new Date(`${window.data}T00:00:00Z`)
  return Number.isFinite(date.getTime()) ? date : undefined
}

export function useSoftwareReturns(assignmentId: string, enabled: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'software-returns', assignmentId],
    enabled: session.state === 'authenticated' && enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await returnRequestList(
          { assignmentId, page: 1, pageSize: 1 },
          {
            signal,
            headers: { Authorization: `Bearer ${token}` }
          }
        )
        const items = result.data.data?.items
        if (!Array.isArray(items) || items.some((item) => item.assignmentId !== assignmentId || !isUuid(item.id))) {
          throw new Error('Missing or inconsistent software returns')
        }
        return items[0] ?? null
      })
  })
}

export function useReturnStatus(returnRequestId: string) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'return-status', returnRequestId],
    enabled: session.state === 'authenticated',
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await returnRequestGet(returnRequestId, {
          signal,
          headers: { Authorization: `Bearer ${token}` }
        })
        const record = result.data.data?.returnRequest
        if (record?.id !== returnRequestId) throw new Error('Missing or inconsistent return status')
        return record
      })
  })
}

export function useSoftwareAction(assignmentId: string) {
  const session = useSession()
  const client = useQueryClient()
  return useMutation({
    retry: false,
    mutationFn: (input: ActionInput) =>
      session.write(async (token) => {
        const options = { headers: { Authorization: `Bearer ${token}` } }
        if (input.action === 'renew') {
          if (input.departmentPlan) {
            await assertDepartmentSoftware(token, input.departmentPlan.applicationId, input.departmentPlan.planId)
          }
          const result = await accessRequestRenewalSubmit(
            { assignmentId, businessReason: input.reason, ...input.term },
            options
          )
          const data = result.data.data
          if (!isUuid(data?.request?.id) || (data.outcome !== 'RENEWAL_REQUESTED' && data.outcome !== 'NEW_REQUEST')) {
            throw new Error('Missing or inconsistent renewal result')
          }
          return data.request.id
        }
        const result = await returnRequestSubmit(
          {
            assignmentId,
            reason: input.reason,
            ...(input.fromRequestId ? { fromRequestId: input.fromRequestId } : {})
          },
          options
        )
        const record = result.data.data?.returnRequest
        if (
          !isUuid(record?.id) ||
          record.assignmentId !== assignmentId ||
          record.state !== 'AWAITING_REVOCATION' ||
          record.source !== 'EMPLOYEE_RETURN'
        ) {
          throw new Error('Missing or inconsistent return result')
        }
        return record.id
      }),
    onSettled: async (_, error) => {
      const { status, code, details } = apiErrorInfo(error)
      if (
        status === 422 &&
        code === 'RENEWAL_REQUEST.WINDOW_NOT_OPEN' &&
        typeof details === 'object' &&
        details !== null &&
        'opensOn' in details &&
        typeof details.opensOn === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(details.opensOn)
      ) {
        client.setQueryData(renewalWindowKey(assignmentId), details.opensOn)
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: ['session', 'requests'] }),
        client.invalidateQueries({ queryKey: ['session', 'software'] }),
        client.invalidateQueries({ queryKey: ['session', 'software-summary'] }),
        client.invalidateQueries({ queryKey: ['session', 'software-detail', assignmentId] }),
        client.invalidateQueries({ queryKey: ['session', 'software-returns', assignmentId] })
      ])
    }
  })
}
