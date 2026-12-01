import { Redirect } from 'expo-router'

export default function SpendSubmissionRoute() {
  return <Redirect href={{ pathname: '/live-need-approvals', params: { queue: 'spending' } }} />
}
