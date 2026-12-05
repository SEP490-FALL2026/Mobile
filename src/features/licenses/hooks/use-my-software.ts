import { useQuery } from '@tanstack/react-query'

import { usePersonalDashboard } from '@/shared/api/use-personal-dashboard'
import { meSoftwareRightList } from '@/shared/api/generated/api/me/me'
import type { MySoftwarePageResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/me'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { LIST_PAGE_SIZE } from '@/shared/lib/list-page-size'

export function useMySoftware(
  page: number,
  view: 'current' | 'ended',
  planIds: readonly string[],
  onlyExpiring: boolean
) {
  const session = useSession()
  const enabled = session.state === 'authenticated'
  const profile = useAccountProfile()
  const software = useQuery({
    queryKey: ['session', 'software', view, page, onlyExpiring, ...planIds],
    enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const options = { signal, headers: { Authorization: `Bearer ${token}` } }
        async function readPage(number: number, pageSize: number) {
          const result = await meSoftwareRightList({ view, page: number, pageSize }, options)
          if (!result.data.data) throw new Error('Missing software response data')
          return result.data.data
        }
        if (!planIds.length && !onlyExpiring) return readPage(page, LIST_PAGE_SIZE)

        const matchesFilter = (item: MySoftwarePageResponseDtoDataItemsItem) =>
          (!onlyExpiring || item.expiringSoon) && (!planIds.length || planIds.includes(item.plan.id))
        const first = await readPage(1, 100)
        const items = first.items.filter(matchesFilter)
        for (let nextPage = 2; nextPage <= first.pagination.totalPages; nextPage += 1) {
          const result = await readPage(nextPage, 100)
          items.push(...result.items.filter(matchesFilter))
        }
        return {
          ...first,
          items: items.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE),
          pagination: {
            page,
            pageSize: LIST_PAGE_SIZE,
            totalItems: items.length,
            totalPages: Math.ceil(items.length / LIST_PAGE_SIZE)
          }
        }
      })
  })
  const summary = usePersonalDashboard()

  return { profile, software, summary }
}
