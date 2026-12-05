import { useQuery } from '@tanstack/react-query'
import { Redirect, useRouter, type Href } from 'expo-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { apiErrorInfo } from '@/shared/api/api-error'
import { managerDashboardGet } from '@/shared/api/generated/api/dashboards/dashboards'
import type { ManagerDashboardResponseDtoDataSections } from '@/shared/api/generated/contracts/dashboards'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { createNeedApprovalStyles } from '../components/need-approval-styles'
import { formatGhostDate } from '../model/ghost-seat.model'

const sectionSources: {
  section: keyof ManagerDashboardResponseDtoDataSections
  operation?: string
  destination?: Href
}[] = [
  { section: 'needApprovals', operation: 'needDecisionList', destination: '/live-need-approvals' },
  { section: 'ghostSeats', operation: 'ghostSeatQueueList', destination: '/ghost-seats' },
  {
    section: 'spendQueue',
    operation: 'spendQueueList',
    destination: { pathname: '/live-need-approvals', params: { queue: 'spending' } }
  },
  { section: 'approvedBudgetLines', operation: 'budgetMine', destination: '/mobile-budget' },
  { section: 'budgetProposals' },
  { section: 'departmentSoftware' },
  { section: 'spending' }
]

export function ManagerOverviewScreen() {
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const session = useSession()
  const profile = useAccountProfile()
  const scope = profile.data?.managerScope
  const permitted =
    session.state === 'authenticated' &&
    !profile.isError &&
    !!scope &&
    profile.data?.roles.length === 1 &&
    profile.data.roles[0] === 'MANAGER'
  const dashboard = useQuery({
    queryKey: ['session', 'manager-dashboard', scope?.departmentId],
    enabled: permitted,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const { data } = await managerDashboardGet({ signal, headers: { Authorization: `Bearer ${token}` } })
        if (!data.data || data.data.department.id !== scope?.departmentId)
          throw new Error('Missing or inconsistent manager dashboard')
        return data.data
      })
  })
  const forbidden = apiErrorInfo(dashboard.error).code === 'AUTHORIZATION.FORBIDDEN'
  const refetchProfile = profile.refetch
  useEffect(() => {
    if (forbidden) void refetchProfile()
  }, [forbidden, refetchProfile])
  const number = new Intl.NumberFormat(i18n.language)
  const asOf = formatGhostDate(dashboard.data?.asOf, i18n.language)
  if (session.state === 'anonymous') return <Redirect href='/' />
  if ((profile.data && !profile.isError && !permitted) || forbidden) return <Redirect href='/home' />
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/home')} />
        <Text accessibilityRole='header' style={styles.pageTitle}>
          {t('manager.overview.title')}
        </Text>
        {profile.isError || dashboard.isError ? (
          <>
            <ApiErrorNotice error={profile.error ?? dashboard.error} fallback={t('manager.overview.error')} />
            <PressableFeedback
              accessibilityRole='button'
              style={styles.outline}
              onPress={() => void (profile.isError ? profile.refetch() : dashboard.refetch())}
            >
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : dashboard.data ? (
          <>
            <Text style={styles.name}>{dashboard.data.department.name}</Text>
            {asOf ? <Text style={styles.muted}>{t('manager.overview.asOf', { date: asOf })}</Text> : null}
            {sectionSources.map(({ section, operation, destination }) => {
              const row = dashboard.data.sections[section]
              if (row.state === 'NOT_AVAILABLE') return null
              const content = (
                <>
                  <Text style={styles.name}>{t(`manager.overview.sections.${section}`)}</Text>
                  {row.state === 'COUNTED' && row.count !== null ? (
                    <Text style={styles.summaryCount}>{number.format(row.count)}</Text>
                  ) : null}
                </>
              )
              return destination && (row.state === 'COUNTED' || row.sourceOperationId === operation) ? (
                <PressableFeedback
                  key={section}
                  accessibilityRole='button'
                  onPress={() => router.push(destination)}
                  style={styles.card}
                >
                  {content}
                </PressableFeedback>
              ) : (
                <View key={section} style={styles.card}>
                  {content}
                </View>
              )
            })}
          </>
        ) : (
          <LoadingState label={t('manager.overview.loading')} />
        )}
      </ScrollView>
    </SafeAreaView>
  )
}
