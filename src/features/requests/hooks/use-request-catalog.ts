import { useQuery, useQueryClient } from '@tanstack/react-query'

import { meDepartmentSoftwareList } from '@/shared/api/generated/api/department-software-list/department-software-list'
import {
  departmentSoftwareKey,
  listsSoftwarePlan,
  readDepartmentSoftware,
  useDepartmentSoftware
} from '@/shared/api/department-software'
import {
  requestableApplicationList,
  requestablePlanList
} from '@/shared/api/generated/api/requestable-software/requestable-software'
import { useSession } from '@/shared/api/session-context'
import { LIST_PAGE_SIZE } from '@/shared/lib/list-page-size'

const catalogKeys = {
  department: departmentSoftwareKey,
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

export function useRequestAgainPlan(
  applicationId: string,
  planId: string,
  permitted: boolean,
  departmentOnly: boolean
) {
  const session = useSession()
  return useQuery({
    queryKey: [...catalogKeys.plans, applicationId, 'request-again', planId, departmentOnly],
    enabled: session.state === 'authenticated' && permitted,
    retry: false,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (departmentOnly) {
          const entries = await readDepartmentSoftware(token, signal)
          if (!listsSoftwarePlan(entries, applicationId, planId)) {
            return { plan: null, applicationListed: entries.some((entry) => entry.applicationId === applicationId) }
          }
        }
        for (let page = 1; page <= 100; page += 1) {
          const { items, pagination } = await loadCatalogPlans(applicationId, page, signal, token)
          if (pagination.page !== page || !Number.isSafeInteger(pagination.totalPages) || pagination.totalPages < 0) {
            throw new Error('Missing or inconsistent requestable-plan pagination')
          }
          const match = items.find((item) => item.id === planId)
          if (match) {
            return {
              plan: match.canSubmit && ['K1', 'K2', 'K4', 'K5'].includes(match.provisioningType) ? match : null,
              applicationListed: true
            }
          }
          if (page >= pagination.totalPages) return { plan: null, applicationListed: true }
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
  applicationId: string | undefined,
  departmentOnly: boolean,
  departmentCode?: string
) {
  const session = useSession()
  const authenticated = session.state === 'authenticated'
  const restrictedCatalog = useDepartmentSoftware(departmentOnly && mode === 'department', departmentCode)
  const department = useQuery({
    queryKey: [...catalogKeys.department, page],
    enabled: authenticated && mode === 'department' && !departmentOnly,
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
    enabled: authenticated && mode === 'applications' && !departmentOnly,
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
    queryKey: [...catalogKeys.plans, applicationId, page, departmentOnly, departmentCode],
    enabled: authenticated && mode === 'plans' && !!applicationId,
    retry: false,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        if (!applicationId) throw new Error('Missing application ID')
        if (!departmentOnly) return loadCatalogPlans(applicationId, page, signal, token)
        const entries = (await readDepartmentSoftware(token, signal)).filter(
          (entry) => entry.applicationId === applicationId
        )
        if (!entries.length) return { items: [], pagination: { totalPages: 0 } }
        if (entries.some((entry) => entry.planId === null)) return loadCatalogPlans(applicationId, page, signal, token)
        const first = await loadCatalogPlans(applicationId, 1, signal, token)
        const matches = (item: (typeof first.items)[number]) => listsSoftwarePlan(entries, applicationId, item.id)
        const items = first.items.filter(matches)
        for (let next = 2; entries.length > items.length && next <= first.pagination.totalPages; next += 1) {
          const result = await loadCatalogPlans(applicationId, next, signal, token)
          items.push(...result.items.filter(matches))
        }
        return {
          items: items.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE),
          pagination: { totalPages: Math.ceil(items.length / LIST_PAGE_SIZE) }
        }
      })
  })
  const searchText = search.toLocaleLowerCase()
  const matches = restrictedCatalog.data?.filter((entry) =>
    [entry.applicationName, entry.planName].some((value) => value?.toLocaleLowerCase().includes(searchText))
  )
  return {
    department: departmentOnly
      ? {
          ...restrictedCatalog,
          data: matches && {
            items: matches.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE),
            pagination: { totalPages: Math.ceil(matches.length / LIST_PAGE_SIZE) }
          }
        }
      : department,
    applications,
    plans
  }
}
