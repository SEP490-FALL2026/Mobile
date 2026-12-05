import { Redirect, useLocalSearchParams } from 'expo-router'

import { GhostSeatDecisionScreen } from '@/features/manager'
import { isUuid } from '@/shared/lib/is-uuid'

export default function GhostSeatDecisionRoute() {
  const { recommendationId } = useLocalSearchParams<{ recommendationId: string }>()
  if (!isUuid(recommendationId)) return <Redirect href='/ghost-seats' />
  return <GhostSeatDecisionScreen key={recommendationId} recommendationId={recommendationId} />
}
