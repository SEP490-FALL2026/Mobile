import { useLocalSearchParams } from 'expo-router'

import { LiveRequestCreateScreen } from '@/features/requests'
import { isUuid } from '@/shared/lib/is-uuid'

export default function LiveRequestCreateRoute() {
  const { applicationId, applicationName, planId } = useLocalSearchParams<{
    applicationId?: string
    applicationName?: string
    planId?: string
  }>()
  const initialApplication =
    isUuid(applicationId) && typeof applicationName === 'string'
      ? { id: applicationId, name: applicationName.slice(0, 200) }
      : undefined
  const initialPlanId = initialApplication && isUuid(planId) ? planId : undefined
  return (
    <LiveRequestCreateScreen
      key={initialPlanId ?? initialApplication?.id}
      initialApplication={initialApplication}
      initialPlanId={initialPlanId}
    />
  )
}
