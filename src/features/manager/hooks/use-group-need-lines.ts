import { useQuery } from '@tanstack/react-query'

import { accessRequestLineList } from '@/shared/api/generated/api/group-requests/group-requests'
import { useSession } from '@/shared/api/session-context'

export function useGroupNeedLines(requestId: string | undefined, enabled: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'need-approval-lines', requestId],
    enabled: session.state === 'authenticated' && enabled && !!requestId,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (!requestId) throw new Error('Missing group request ID')
        const result = await accessRequestLineList(
          requestId,
          { page: 1, pageSize: 100 },
          { signal, headers: { Authorization: `Bearer ${token}` } }
        )
        const data = result.data.data
        if (
          !data ||
          !Array.isArray(data.items) ||
          data.pagination.page !== 1 ||
          data.pagination.totalPages > 1 ||
          data.items.length !== data.pagination.totalItems
        ) {
          throw new Error('Missing or inconsistent group request lines')
        }
        return data.items
      })
  })
}
