import { useQuery } from '@tanstack/react-query'

import { meDepartmentSoftwareList } from './generated/api/department-software-list/department-software-list'
import type { MyDepartmentSoftwareListResponseDtoDataItemsItem } from './generated/contracts/department-software-list'
import { useSession } from './session-context'

export const departmentSoftwareKey = ['session', 'department-software'] as const

export function requiresDepartmentSoftware(role: string | undefined) {
  return role === 'EMPLOYEE' || role === 'MANAGER'
}

export function listsSoftwarePlan(
  entries: readonly MyDepartmentSoftwareListResponseDtoDataItemsItem[],
  applicationId: string,
  planId: string
) {
  return entries.some(
    (entry) => entry.applicationId === applicationId && (entry.planId === null || entry.planId === planId)
  )
}

export async function readDepartmentSoftware(token: string, signal?: AbortSignal) {
  const entries: MyDepartmentSoftwareListResponseDtoDataItemsItem[] = []
  let departmentId: string | null | undefined
  for (let page = 1; ; page += 1) {
    const result = await meDepartmentSoftwareList(
      { page, pageSize: 100 },
      { signal, headers: { Authorization: `Bearer ${token}` } }
    )
    const data = result.data.data
    if (
      !data ||
      (departmentId !== undefined && data.departmentId !== departmentId) ||
      data.pagination.page !== page ||
      !Number.isSafeInteger(data.pagination.totalPages) ||
      data.pagination.totalPages < 0
    ) {
      throw new Error('Missing or inconsistent department software list')
    }
    departmentId = data.departmentId
    if (!departmentId) return []
    entries.push(...data.items)
    if (page >= data.pagination.totalPages) return entries
  }
}

export function useDepartmentSoftware(enabled: boolean, departmentCode?: string) {
  const session = useSession()
  return useQuery({
    queryKey: [...departmentSoftwareKey, 'all', departmentCode],
    enabled: session.state === 'authenticated' && enabled,
    retry: false,
    queryFn: ({ signal }) => session.read((token) => readDepartmentSoftware(token, signal))
  })
}

export class DepartmentSoftwareUnavailable extends Error {}

export async function assertDepartmentSoftware(token: string, applicationId: string, planId: string) {
  const entries = await readDepartmentSoftware(token)
  if (!listsSoftwarePlan(entries, applicationId, planId)) throw new DepartmentSoftwareUnavailable()
}
