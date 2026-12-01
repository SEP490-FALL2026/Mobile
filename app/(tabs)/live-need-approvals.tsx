import { useLocalSearchParams } from 'expo-router'

import { LiveNeedApprovalsScreen } from '@/features/manager'

export default function LiveNeedApprovalsRoute() {
  const { queue } = useLocalSearchParams<{ queue?: string }>()
  const initialQueue = queue === 'spending' ? 'spending' : 'need'
  return <LiveNeedApprovalsScreen key={initialQueue} initialQueue={initialQueue} />
}
