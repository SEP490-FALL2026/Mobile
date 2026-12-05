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

export function useSpendQueue(page: number, permitted: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: [...spendQueueKey, page],
    enabled: session.state === 'authenticated' && permitted,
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

export function useSpendQueueItem(requestId: string, permitted: boolean, page?: number) {
  const session = useSession()
  return useQuery({
    queryKey: [...spendQueueKey, 'item', requestId, page],
    enabled: session.state === 'authenticated' && permitted,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const pageSize = page === undefined ? 100 : LIST_PAGE_SIZE
        for (let currentPage = page ?? 1; currentPage <= 100 || currentPage === page; currentPage++) {
          const { data } = await spendQueueList(
            { page: currentPage, pageSize },
            { signal, headers: { Authorization: `Bearer ${token}` } }
          )
          const result = data.data
          if (
            !result ||
            !Array.isArray(result.items) ||
            result.pagination.page !== currentPage ||
            !Number.isSafeInteger(result.pagination.totalPages) ||
            result.pagination.totalPages < 0
          )
            throw new Error('Missing or inconsistent spending queue page')
          const item = result.items.find((candidate) => candidate.requestId === requestId)
          if (item) return item
          if (page !== undefined || currentPage >= result.pagination.totalPages) return null
        }
        throw new Error('Spending queue search exceeded page limit')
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
  | { kind: 'batch'; body: SubmitBatchBodyDto & { requestIds: [string] } }
  | { kind: 'reserve'; id: string; body: ReserveConfirmationBodyDto }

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
          return {
            requestId: action.id,
            outcome:
              confirmation.confirmationKept && confirmation.result === 'SPEND_STEP_OPENED'
                ? ('SENT_TO_APPROVER' as const)
                : ('STOPPED' as const),
            reasons: confirmation.blockedReasons
          }
        }
        const { data } = await spendBatchSubmit(action.body, options)
        const results = data.data?.results
        const result = results?.[0]
        if (
          results?.length !== 1 ||
          result?.requestId !== action.body.requestIds[0] ||
          data.data?.batch.itemCount !== 1
        )
          throw new Error('Inconsistent spending batch response')
        return {
          requestId: result.requestId,
          outcome: result.outcome,
          reasons: result.stopReason ? [result.stopReason] : []
        }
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
