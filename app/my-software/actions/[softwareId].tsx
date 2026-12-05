import { Redirect, useLocalSearchParams } from 'expo-router'

import { SoftwareActionScreen } from '@/features/licenses'
import { isUuid } from '@/shared/lib/is-uuid'

export default function SoftwareActionRoute() {
  const { softwareId, action, fromRequestId } = useLocalSearchParams()
  if (!isUuid(softwareId) || (action !== 'renew' && action !== 'return')) return <Redirect href='/my-software' />
  return (
    <SoftwareActionScreen
      assignmentId={softwareId}
      action={action}
      fromRequestId={action === 'return' && isUuid(fromRequestId) ? fromRequestId : undefined}
    />
  )
}
