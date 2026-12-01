import { Redirect, useLocalSearchParams } from 'expo-router'

import { SpendSubmissionReviewScreen } from '@/features/manager'
import { isUuid } from '@/shared/lib/is-uuid'
import { LIST_PAGE_SIZE } from '@/shared/lib/list-page-size'

export default function SpendSubmissionReviewRoute() {
  const params = useLocalSearchParams<{ ids: string; page: string; reserve?: string }>()
  const ids = typeof params.ids === 'string' ? params.ids.split(',') : []
  const page = Number(params.page)
  const reserve = params.reserve === '1'
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    ids.length < 1 ||
    ids.length > LIST_PAGE_SIZE ||
    (reserve && ids.length !== 1) ||
    new Set(ids).size !== ids.length ||
    !ids.every(isUuid)
  )
    return <Redirect href={{ pathname: '/live-need-approvals', params: { queue: 'spending' } }} />
  return <SpendSubmissionReviewScreen requestIds={ids} page={page} reserve={reserve} />
}
