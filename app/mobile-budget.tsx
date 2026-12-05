import { useLocalSearchParams } from 'expo-router'

import { budgetView, MobileBudgetScreen } from '@/features/mobile-budget'

export default function MobileBudgetRoute() {
  const { view, id, year, tablePage, costCenterId } = useLocalSearchParams<{
    view?: string
    id?: string
    year?: string
    tablePage?: string
    costCenterId?: string
  }>()
  return (
    <MobileBudgetScreen
      key={`${view ?? ''}:${id ?? ''}:${year ?? ''}:${costCenterId ?? ''}`}
      view={budgetView(view)}
      id={id}
      initialYear={year}
      tablePage={tablePage}
      initialCostCenterId={costCenterId}
    />
  )
}
