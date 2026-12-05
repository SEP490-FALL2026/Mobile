import { Redirect, useLocalSearchParams } from 'expo-router'

import { SpendSubmissionReviewScreen } from '@/features/manager'
import { isUuid } from '@/shared/lib/is-uuid'

export default function SpendSubmissionReviewRoute() {
  const { requestId, page: pageParam } = useLocalSearchParams<{ requestId: string; page?: string }>()
  const page = pageParam === undefined ? undefined : Number(pageParam)
  if (!isUuid(requestId) || (page !== undefined && (!Number.isSafeInteger(page) || page < 1)))
    return <Redirect href={{ pathname: '/live-need-approvals', params: { queue: 'spending' } }} />
  return <SpendSubmissionReviewScreen key={requestId} requestId={requestId} page={page} />
}
