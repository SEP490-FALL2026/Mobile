import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import {
  ghostSeatDecisionCreate,
  ghostSeatQueueList,
  ghostSeatRecommendationGet
} from '@/shared/api/generated/api/ghost-seats/ghost-seats'
import { policyStepGet } from '@/shared/api/generated/api/policies/policies'
import type { GhostSeatDecisionBodyDto } from '@/shared/api/generated/contracts/ghost-seats'

const key = ['session', 'ghost-seats'] as const

export function useGhostSeatAccess() {
  const session = useSession()
  const profile = useAccountProfile()
  const manager = profile.data?.roles.length === 1 && profile.data.roles[0] === 'MANAGER'
  const permitted =
    session.state === 'authenticated' && !profile.isError && Boolean(manager && profile.data?.managerScope)
  return { session, profile, permitted }
}

export function useGhostSeatQueue(page: number, enabled: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: [...key, 'queue', page],
    enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await ghostSeatQueueList(
          { page, pageSize: 20 },
          { signal, headers: { Authorization: `Bearer ${token}` } }
        )
        if (!data.data || data.data.pagination.page !== page)
          throw new Error('Missing or inconsistent ghost seat queue')
        return data.data
      })
  })
}

export function useGhostSeatRecommendation(id: string, enabled: boolean) {
  const session = useSession()
  const detail = useQuery({
    queryKey: [...key, 'recommendation', id],
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await ghostSeatRecommendationGet(id, { signal, headers: { Authorization: `Bearer ${token}` } })
        const item = data.data?.recommendation
        if (item?.id !== id) throw new Error('Missing or inconsistent ghost seat recommendation')
        return item
      })
  })
  const pending = detail.data?.state === 'AWAITING_DECISION' || detail.data?.state === 'RETURNED_TO_HEAD'
  const assigned = useQuery({
    queryKey: [...key, 'assigned', id],
    enabled: enabled && pending,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        for (let page = 1; page <= 100; page++) {
          const { data } = await ghostSeatQueueList(
            { page, pageSize: 100 },
            { signal, headers: { Authorization: `Bearer ${token}` } }
          )
          const result = data.data
          if (
            !result ||
            result.pagination.page !== page ||
            !Number.isSafeInteger(result.pagination.totalPages) ||
            result.pagination.totalPages < 0
          )
            throw new Error('Missing or inconsistent ghost seat queue')
          const item = result.items.find((candidate) => candidate.id === id)
          if (item) return item
          if (page >= result.pagination.totalPages) return null
        }
        throw new Error('Ghost seat queue search exceeded page limit')
      })
  })
  return { detail, assigned, pending }
}

export function useGhostSeatPolicy(enabled: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'policy-step', 'POL-MF5', '5.4'],
    enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await policyStepGet('POL-MF5', '5.4', {
          signal,
          headers: { Authorization: `Bearer ${token}` }
        })
        if (!data.data) throw new Error('Missing ghost seat checklist')
        return data.data
      })
  })
}

export function useGhostSeatDecision(id: string) {
  const session = useSession()
  const client = useQueryClient()
  return useMutation({
    retry: false,
    mutationFn: (body: Omit<GhostSeatDecisionBodyDto, 'items'>) =>
      session.write(async (token) => {
        const { data } = await ghostSeatDecisionCreate(
          { ...body, items: [{ recommendationId: id }] },
          {
            headers: { Authorization: `Bearer ${token}` }
          }
        )
        const items = data.data?.items
        const result = items?.[0]
        if (
          items?.length !== 1 ||
          result?.recommendationId !== id ||
          result.choice !== body.choice ||
          (body.choice === 'KEEP' && result.outcome !== 'KEPT') ||
          (body.choice === 'EXEMPT' && result.outcome !== 'EXEMPTED') ||
          (body.choice === 'RECLAIM' && result.outcome !== 'RECLAIM_DECIDED' && result.outcome !== 'LEFT_TO_EXPIRE')
        )
          throw new Error('Missing or inconsistent ghost seat decision')
        return result
      }),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ['session', 'manager-dashboard'] }),
        client.invalidateQueries({ queryKey: ['session', 'notifications'] })
      ])
    }
  })
}
