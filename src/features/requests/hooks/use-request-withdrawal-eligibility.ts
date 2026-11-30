import { useQuery } from '@tanstack/react-query'

import { meAccessRequestList } from '@/shared/api/generated/api/me/me'
import type { AccessRequestResponseDtoDataRequest } from '@/shared/api/generated/contracts/access-requests'
import { useSession } from '@/shared/api/session-context'

export function useRequestWithdrawalEligibility(
  request: AccessRequestResponseDtoDataRequest | undefined,
  employeeId: string | undefined
) {
  const session = useSession()
  const requestId = request?.id
  const submittedAt = request?.submittedAt
  return useQuery({
    queryKey: ['session', 'request-withdrawal-eligibility', requestId, submittedAt],
    enabled:
      session.state === 'authenticated' &&
      !!request &&
      !!employeeId &&
      request.requester.employeeId === employeeId &&
      !request.withdrawal,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (!requestId || !submittedAt) throw new Error('Missing request')
        const submitted = Date.parse(submittedAt)
        if (!Number.isFinite(submitted)) throw new Error('Missing request submission time')
        // A one-millisecond window finds this submission without scanning the user's entire history.
        const from = new Date(submitted).toISOString()
        const to = new Date(submitted + 1).toISOString()
        for (let page = 1; page <= 100; page += 1) {
          const result = await meAccessRequestList(
            { involvement: 'SENT', from, to, page, pageSize: 100 },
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
            throw new Error('Missing or inconsistent withdrawal eligibility page')
          const item = data.items.find((candidate) => candidate.id === requestId)
          if (item) return item.canWithdraw === true
          if (page >= data.pagination.totalPages) return false
        }
        throw new Error('Withdrawal eligibility search exceeded page limit')
      })
  })
}
