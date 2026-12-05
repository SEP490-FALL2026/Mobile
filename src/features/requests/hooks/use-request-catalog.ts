import { useQuery, useQueryClient } from '@tanstack/react-query'

import { meDepartmentSoftwareList } from '@/shared/api/generated/api/department-software-list/department-software-list'
import {
  requestableApplicationList,
  requestablePlanList
} from '@/shared/api/generated/api/requestable-software/requestable-software'
import { useSession } from '@/shared/api/session-context'
import { LIST_PAGE_SIZE } from '@/shared/lib/list-page-size'

const catalogKeys = {
  department: ['session', 'department-software'],
  applications: ['session', 'requestable-applications'],
  plans: ['session', 'requestable-plans']
} as const

async function loadCatalogPlans(applicationId: string, page: number, signal: AbortSignal, token: string) {
  const result = await requestablePlanList(
    { applicationId, page, pageSize: LIST_PAGE_SIZE },
    {
      signal,
      headers: { Authorization: `Bearer ${token}` }
    }
  )
  const data = result.data.data
  if (!data || data.items.some((item) => item.application.id !== applicationId)) {
    throw new Error('Missing or inconsistent requestable plans')
  }
  return data
}

export function useRequestAgainPlan(applicationId: string, planId: string, permitted: boolean) {
  const session = useSession()
  return useQuery({
    queryKey: [...catalogKeys.plans, applicationId, 'request-again', planId],
    enabled: session.state === 'authenticated' && permitted,
    retry: false,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        for (let page = 1; page <= 100; page += 1) {
          const { items, pagination } = await loadCatalogPlans(applicationId, page, signal, token)
          if (pagination.page !== page || !Number.isSafeInteger(pagination.totalPages) || pagination.totalPages < 0) {
            throw new Error('Missing or inconsistent requestable-plan pagination')
          }
          const match = items.find((item) => item.id === planId)
          if (match) return match.canSubmit && ['K1', 'K2', 'K4', 'K5'].includes(match.provisioningType) ? match : null
          if (page >= pagination.totalPages) return null
        }
        throw new Error('Requestable-plan pagination limit exceeded')
      })
  })
}

export function useRefreshRequestCatalog() {
  const client = useQueryClient()
  return () => Promise.all(Object.values(catalogKeys).map((queryKey) => client.invalidateQueries({ queryKey })))
}

export function isNoDepartment(error: unknown) {
  if (typeof error !== 'object' || error === null || !('info' in error)) return false
  const info = error.info
  if (typeof info !== 'object' || info === null || !('error' in info)) return false
  const detail = info.error
  return (
    typeof detail === 'object' &&
    detail !== null &&
    'code' in detail &&
    detail.code === 'REQUESTABLE_SOFTWARE.NO_DEPARTMENT'
  )
}

export function useRequestCatalog(
  mode: 'department' | 'applications' | 'plans',
  search: string,
  page: number,
  applicationId?: string
) {
  const session = useSession()
  const authenticated = session.state === 'authenticated'
  const department = useQuery({
    queryKey: [...catalogKeys.department, page],
    enabled: authenticated && mode === 'department',
    retry: false,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await meDepartmentSoftwareList(
          { page, pageSize: LIST_PAGE_SIZE },
          {
            signal,
            headers: { Authorization: `Bearer ${token}` }
          }
        )
        if (!result.data.data) throw new Error('Missing department software')
        return result.data.data
      })
  })
  const applications = useQuery({
    queryKey: [...catalogKeys.applications, search, page],
    enabled: authenticated && mode === 'applications',
    retry: false,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await requestableApplicationList(
          { search: search || undefined, page, pageSize: LIST_PAGE_SIZE },
          {
            signal,
            headers: { Authorization: `Bearer ${token}` }
          }
        )
        if (!result.data.data) throw new Error('Missing requestable applications')
        return result.data.data
      })
  })
  const plans = useQuery({
    queryKey: [...catalogKeys.plans, applicationId, page],
    enabled: authenticated && mode === 'plans' && !!applicationId,
    retry: false,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (!applicationId) throw new Error('Missing application ID')
        return loadCatalogPlans(applicationId, page, signal, token)
      })
  })
  return { department, applications, plans }
}
