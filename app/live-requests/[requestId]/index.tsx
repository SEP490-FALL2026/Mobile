import { Redirect, useLocalSearchParams } from 'expo-router'

import { LiveRequestDetailsScreen } from '@/features/requests'
import { isUuid } from '@/shared/lib/is-uuid'

export default function LiveRequestDetailsRoute() {
  const { requestId, source } = useLocalSearchParams<{ requestId?: string | string[]; source?: string }>()
  if (!isUuid(requestId)) return <Redirect href='/live-requests' />
  return <LiveRequestDetailsScreen requestId={requestId} fromSpending={source === 'spending'} />
}
