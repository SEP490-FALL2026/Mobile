import { Redirect, useLocalSearchParams } from 'expo-router'

import { PublishedPolicyScreen } from '@/features/policy'

export default function PublishedPolicyRoute() {
  const { code } = useLocalSearchParams<{ code: string }>()
  return typeof code === 'string' && /^[A-Z0-9-]{3,30}$/.test(code) ? (
    <PublishedPolicyScreen code={code} />
  ) : (
    <Redirect href='/live-inbox' />
  )
}
