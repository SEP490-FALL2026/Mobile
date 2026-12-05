import { useLocalSearchParams } from 'expo-router'

import { MySoftwareScreen } from '@/features/licenses'
import { isUuid } from '@/shared/lib/is-uuid'

export default function MySoftwareRoute() {
  const { planId, newPlanId, filter, visit } = useLocalSearchParams<{
    planId?: string
    newPlanId?: string
    filter?: string
    visit?: string
  }>()
  const incomingPlanIds = [...new Set([planId, newPlanId].filter(isUuid))]
  const initialFilter = filter === 'expiring' ? 'expiring' : 'all'
  return (
    <MySoftwareScreen
      key={`${initialFilter}:${visit ?? ''}:${incomingPlanIds.join(',')}`}
      initialFilter={initialFilter}
      planIds={incomingPlanIds}
    />
  )
}
