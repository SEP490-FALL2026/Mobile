import { Redirect, useLocalSearchParams } from 'expo-router'

import { ReturnStatusScreen } from '@/features/licenses'
import { isUuid } from '@/shared/lib/is-uuid'

export default function ReturnStatusRoute() {
  const { returnRequestId } = useLocalSearchParams()
  if (!isUuid(returnRequestId)) return <Redirect href='/my-software' />
  return <ReturnStatusScreen returnRequestId={returnRequestId} />
}
