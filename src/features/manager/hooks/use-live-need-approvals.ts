import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { accessRequestGet, accessRequestNeedDecide } from '@/shared/api/generated/api/access-requests/access-requests'
import { needDecisionList } from '@/shared/api/generated/api/need-decisions/need-decisions'
import { policyStepGet } from '@/shared/api/generated/api/policies/policies'
import { employeeProfileLookup } from '@/shared/api/generated/api/profile/profile'
import type { NeedDecisionBodyDto } from '@/shared/api/generated/contracts/access-requests'
import { useSession } from '@/shared/api/session-context'
import { LIST_PAGE_SIZE } from '@/shared/lib/list-page-size'

import type { WithPolicyConfirmations } from '@/entities/access-request/policy-cross-check'

import { spendQueueKey } from './use-spend-submission'

// The Manager's assigned queue, one page at a time.
export function useNeedQueue(page: number, permitted = true) {
  const session = useSession()
  const enabled = session.state === 'authenticated' && permitted
  return useQuery({
    queryKey: ['session', 'need-approvals', page],
    enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await needDecisionList(
          { page, pageSize: LIST_PAGE_SIZE },
          { signal, headers: { Authorization: `Bearer ${token}` } }
        )
        if (!result.data.data) throw new Error('Missing need approval queue')
        return result.data.data
      })
  })
}

export function useNeedQueueAvatars(employeeIds: string[]) {
  const session = useSession()
  const ids = [...new Set(employeeIds)].sort()
  return useQuery({
    queryKey: ['session', 'need-queue-avatars', ids],
    enabled: session.state === 'authenticated' && ids.length > 0,
    staleTime: 10 * 60 * 1000,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await employeeProfileLookup(
          { employeeIds: ids },
          { signal, headers: { Authorization: `Bearer ${token}` } }
        )
        return data.data?.items ?? []
      })
  })
}

// Detail, policy 1.2 checklist and the decision write for one assigned request.
export function useNeedApproval(requestId: string | undefined, permitted = true, includePolicy = true) {
  const session = useSession()
  const client = useQueryClient()
  const enabled = session.state === 'authenticated' && permitted
  const detail = useQuery({
    queryKey: ['session', 'need-approval-detail', requestId],
    enabled: enabled && !!requestId,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (!requestId) throw new Error('Missing request ID')
        const result = await accessRequestGet(requestId, { signal, headers: { Authorization: `Bearer ${token}` } })
        if (!result.data.data || !('request' in result.data.data) || result.data.data.request.id !== requestId) {
          throw new Error('Missing or inconsistent request details')
        }

        return result.data.data.request
      })
  })
  const policy = useQuery({
    queryKey: ['session', 'policy-step', 'POL-MF1', '1.2'],
    enabled: enabled && !!requestId && includePolicy,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await policyStepGet('POL-MF1', '1.2', {
          signal,
          headers: { Authorization: `Bearer ${token}` }
        })
        if (!result.data.data) throw new Error('Missing policy checklist')
        return result.data.data
      })
  })
  const decision = useMutation({
    retry: false,
    mutationFn: ({ id, body }: { id: string; body: WithPolicyConfirmations<NeedDecisionBodyDto> }) =>
      session.write(async (token) => {
        const result = await accessRequestNeedDecide(id, body, { headers: { Authorization: `Bearer ${token}` } })
        const request = result.data.data?.request
        const expected = body.decision === 'APPROVE' ? 'APPROVED' : body.decision === 'REJECT' ? 'REJECTED' : 'RETURNED'
        if (!request || request.id !== id || request.needDecision?.decision !== expected) {
          throw new Error('Missing or inconsistent decision response')
        }
        return {
          ...request,
          messageText: result.data.messageText,
          contentLanguage: result.headers.get('Content-Language')
        }
      }),
    onSettled: async (_, __, { id }) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['session', 'need-approvals'] }),
        client.invalidateQueries({ queryKey: spendQueueKey }),
        client.invalidateQueries({ queryKey: ['session', 'notification-need-approval'] }),
        client.invalidateQueries({ queryKey: ['session', 'need-approval-detail', id] }),
        client.invalidateQueries({ queryKey: ['session', 'request', id] }),
        client.invalidateQueries({ queryKey: ['session', 'notifications'] })
      ])
    }
  })
  return { detail, policy, decision }
}

// Finds a request in the caller's assigned queue (all pages); null when it is not assigned to them.
export function useAssignedNeedApproval(requestId: string | undefined, permitted: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'notification-need-approval', requestId],
    enabled: session.state === 'authenticated' && permitted && !!requestId,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (!requestId) throw new Error('Missing notification request ID')
        for (let page = 1; page <= 100; page += 1) {
          const result = await needDecisionList(
            { page, pageSize: 100 },
            { signal, headers: { Authorization: `Bearer ${token}` } }
          )
          const data = result.data.data
          if (
            !data ||
            !Array.isArray(data.items) ||
            data.pagination.page !== page ||
            !Number.isSafeInteger(data.pagination.totalPages) ||
            data.pagination.totalPages < 0
          )
            throw new Error('Missing or inconsistent need approval page')
          const item = data.items.find((candidate) => candidate.requestId === requestId)
          if (item) return item
          if (page >= data.pagination.totalPages) return null
        }
        throw new Error('Need approval search exceeded page limit')
      })
  })
}
