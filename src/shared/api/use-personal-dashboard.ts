import { useQuery } from '@tanstack/react-query'

import { employeeDashboardGet } from './generated/api/dashboards/dashboards'
import { useSession } from './session-context'

export function usePersonalDashboard(permitted = true) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'software-summary'],
    enabled: session.state === 'authenticated' && permitted,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await employeeDashboardGet({ signal, headers: { Authorization: `Bearer ${token}` } })
        if (!result.data.data) throw new Error('Missing dashboard response data')
        return result.data.data.sections
      })
  })
}
