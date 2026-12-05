import { Redirect, useLocalSearchParams } from 'expo-router'

import { GhostSeatDetailScreen } from '@/features/manager'
import { isUuid } from '@/shared/lib/is-uuid'

export default function GhostSeatDetailRoute() {
  const { recommendationId } = useLocalSearchParams<{ recommendationId: string }>()
  if (!isUuid(recommendationId)) return <Redirect href='/ghost-seats' />
  return <GhostSeatDetailScreen key={recommendationId} recommendationId={recommendationId} />
}
