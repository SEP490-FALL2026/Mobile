import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { policyStepGet } from '@/shared/api/generated/api/policies/policies'
import {
  spendBatchSubmit,
  spendQueueList,
  spendReserveConfirm
} from '@/shared/api/generated/api/spend-submission/spend-submission'
import type { ReserveConfirmationBodyDto, SubmitBatchBodyDto } from '@/shared/api/generated/contracts/spend-submission'
import { useSession } from '@/shared/api/session-context'
import { LIST_PAGE_SIZE } from '@/shared/lib/list-page-size'

export const spendQueueKey = ['session', 'manager-spend-queue'] as const

export function useSpendQueue(page: number, permitted: boolean, review = false) {
  const session = useSession()
  return useQuery({
    queryKey: [...spendQueueKey, page],
    enabled: session.state === 'authenticated' && permitted,
    ...(review ? { refetchOnMount: 'always' as const } : {}),
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await spendQueueList(
          { page, pageSize: LIST_PAGE_SIZE },
          { signal, headers: { Authorization: `Bearer ${token}` } }
        )
        if (!data.data) throw new Error('Missing spending queue')
        return data.data
      })
  })
}

export function useReservePolicy(enabled: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'policy-step', 'POL-MF1', '1.6'],
    enabled: session.state === 'authenticated' && enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await policyStepGet('POL-MF1', '1.6', {
          signal,
          headers: { Authorization: `Bearer ${token}` }
        })
        if (!data.data) throw new Error('Missing reserve confirmation checklist')
        return data.data
      })
  })
}

export type SpendAction =
  { kind: 'batch'; body: SubmitBatchBodyDto } | { kind: 'reserve'; id: string; body: ReserveConfirmationBodyDto }

export function useSpendSubmission() {
  const session = useSession()
  const client = useQueryClient()
  return useMutation({
    retry: false,
    mutationFn: (action: SpendAction) =>
      session.write(async (token) => {
        const options = { headers: { Authorization: `Bearer ${token}` } }
        if (action.kind === 'reserve') {
          const { data } = await spendReserveConfirm(action.id, action.body, options)
          const confirmation = data.data?.reserveConfirmation
          if (confirmation?.requestId !== action.id) throw new Error('Inconsistent reserve response')
          return [
            {
              requestId: action.id,
              outcome:
                confirmation.result === 'SPEND_STEP_OPENED' ? ('SENT_TO_APPROVER' as const) : ('STOPPED' as const),
              reasons: confirmation.blockedReasons
            }
          ]
        }
        const { data } = await spendBatchSubmit(action.body, options)
        const results = data.data?.results
        if (
          !results ||
          results.length !== action.body.requestIds.length ||
          !action.body.requestIds.every((id) => results.some((result) => result.requestId === id))
        )
          throw new Error('Inconsistent spending batch response')
        return results.map(({ requestId, outcome, stopReason }) => ({
          requestId,
          outcome,
          reasons: stopReason ? [stopReason] : []
        }))
      }),
    onSettled: async () => {
      const keys = ['request', 'requests', 'request-events', 'need-approval-detail', 'notifications', 'spend-approvals']
      await Promise.all([
        client.invalidateQueries({ queryKey: spendQueueKey }),
        ...keys.map((key) => client.invalidateQueries({ queryKey: ['session', key] }))
      ])
    }
  })
}
