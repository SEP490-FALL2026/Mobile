import { Redirect, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { apiErrorInfo } from '@/shared/api/api-error'
import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { GhostSeatQueueFacts } from '../components/ghost-seat-queue-facts'
import { createNeedApprovalStyles } from '../components/need-approval-styles'
import { useGhostSeatAccess, useGhostSeatRecommendation } from '../hooks/use-ghost-seats'
import { formatGhostDate, formatMinorMoney } from '../model/ghost-seat.model'

export function GhostSeatDetailScreen({ recommendationId }: { recommendationId: string }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const { session, profile, permitted } = useGhostSeatAccess()
  const { detail, assigned, pending } = useGhostSeatRecommendation(recommendationId, permitted)
  const item = detail.data
  const saving = item?.potentialSaving
  const amount =
    saving && saving.realisableAt !== 'NEVER'
      ? formatMinorMoney(saving.monthlyAmountMinor, saving.currency, i18n.language)
      : undefined
  const savingDate =
    saving?.amountAtPointMinor && saving.realisableAt !== 'UNKNOWN' && saving.realisableAt !== 'NEVER'
      ? formatGhostDate(saving.realisableOn, i18n.language)
      : undefined
  const lastActive = formatGhostDate(item?.lastActiveDate, i18n.language)
  const leftOn = formatGhostDate(item?.holderLeftOn, i18n.language)
  const failed = profile.isError || detail.isError || assigned.isError
  const authorized = pending ? Boolean(assigned.data) && !assigned.isFetching : true
  const forbidden = apiErrorInfo(detail.error).status === 403
  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !permitted) return <Redirect href='/home' />
  if (forbidden) return <Redirect href='/ghost-seats' />
  const evidence = item?.evidence
  const sources: unknown[] = Array.isArray(evidence?.sources) ? evidence.sources : []
  const thresholdSet = evidence?.thresholds
  const thresholds =
    thresholdSet && typeof thresholdSet === 'object' && 'values' in thresholdSet ? thresholdSet.values : undefined
  const number = new Intl.NumberFormat(i18n.language)
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/ghost-seats')} />
        {failed ? (
          <>
            <ApiErrorNotice
              error={profile.error ?? detail.error ?? assigned.error}
              fallback={t('manager.ghost.detailError')}
            />
            <PressableFeedback
              accessibilityRole='button'
              style={styles.outline}
              onPress={() =>
                void (profile.isError ? profile.refetch() : detail.isError ? detail.refetch() : assigned.refetch())
              }
            >
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : !item || (pending && assigned.isFetching) ? (
          <LoadingState label={t('manager.ghost.loading')} />
        ) : (
          <>
            <Text accessibilityRole='header' style={styles.pageTitle}>
              {item.application.applicationName}
            </Text>
            <Text style={styles.muted}>{item.plan.planName}</Text>
            {assigned.data ? (
              <View style={styles.card}>
                <Text style={styles.name}>{assigned.data.holder.fullName}</Text>
                <GhostSeatQueueFacts item={assigned.data} />
              </View>
            ) : (
              <Text style={styles.muted}>
                {t(item.state === 'PAUSED' ? 'manager.ghost.paused' : 'manager.ghost.unavailable')}
              </Text>
            )}
            <View style={styles.card}>
              <Text accessibilityRole='header' style={styles.name}>
                {t('manager.ghost.evidenceTitle')}
              </Text>
              {item.confidence ? (
                <Text style={styles.muted}>{t(`manager.ghost.confidence.${item.confidence}`)}</Text>
              ) : null}
              {item.activityStatus ? (
                <Text style={styles.value}>{t(`manager.ghost.activity.${item.activityStatus}`)}</Text>
              ) : null}
              {item.inactiveDays !== null ? (
                <Text style={styles.value}>
                  {t('manager.ghost.inactiveDays', {
                    count: item.inactiveDays,
                    days: new Intl.NumberFormat(i18n.language).format(item.inactiveDays)
                  })}
                </Text>
              ) : null}
              {lastActive ? (
                <Text style={styles.muted}>{t('manager.ghost.lastActive', { date: lastActive })}</Text>
              ) : null}
              {item.usageLabels.includes('LOW_CONFIDENCE') ? (
                <Text style={styles.muted}>{t('manager.ghost.weakEvidence')}</Text>
              ) : null}
              {item.usageLabels.includes('P-05') ? (
                <Text style={styles.muted}>{t('manager.ghost.collectorEvidence')}</Text>
              ) : null}
              {typeof evidence?.coverageDays === 'number' ? (
                <Text style={styles.muted}>
                  {t('manager.ghost.coverageDays', { days: number.format(evidence.coverageDays) })}
                </Text>
              ) : null}
              {thresholds &&
              typeof thresholds === 'object' &&
              'monitor' in thresholds &&
              typeof thresholds.monitor === 'number' &&
              'review' in thresholds &&
              typeof thresholds.review === 'number' &&
              'action' in thresholds &&
              typeof thresholds.action === 'number' ? (
                <Text style={styles.muted}>
                  {t('manager.ghost.thresholds', {
                    monitor: number.format(thresholds.monitor),
                    review: number.format(thresholds.review),
                    action: number.format(thresholds.action)
                  })}
                </Text>
              ) : null}
              {sources.map((source, index) => {
                if (!source || typeof source !== 'object' || !('name' in source) || typeof source.name !== 'string')
                  return null
                const from =
                  'coverageFrom' in source && typeof source.coverageFrom === 'string'
                    ? formatGhostDate(source.coverageFrom, i18n.language)
                    : undefined
                const to =
                  'coverageTo' in source && typeof source.coverageTo === 'string'
                    ? formatGhostDate(source.coverageTo, i18n.language)
                    : undefined
                return (
                  <Text key={`${source.name}-${index}`} style={styles.muted}>
                    {from && to
                      ? t('manager.ghost.sourceCoverage', { name: source.name, from, to })
                      : t('manager.ghost.source', { name: source.name })}
                  </Text>
                )
              })}
            </View>
            {saving?.realisableAt === 'NEVER' ? <Text style={styles.muted}>{t('manager.ghost.noSaving')}</Text> : null}
            {amount ? (
              <Text style={styles.summaryLabel}>
                {savingDate
                  ? t('manager.ghost.savingFrom', { amount, date: savingDate })
                  : t('manager.ghost.saving', { amount })}
              </Text>
            ) : null}
            {item.labels.revocationUnderWay ? <Text style={styles.muted}>{t('manager.ghost.revoking')}</Text> : null}
            {leftOn ? <Text style={styles.muted}>{t('manager.ghost.holderLeft', { date: leftOn })}</Text> : null}
          </>
        )}
      </ScrollView>
      {!failed && pending && authorized ? (
        <View style={styles.footer}>
          <PressableFeedback
            accessibilityRole='button'
            style={styles.primary}
            onPress={() =>
              router.push({ pathname: '/ghost-seats/[recommendationId]/decide', params: { recommendationId } })
            }
          >
            <Text style={styles.primaryText}>{t('manager.live.makeDecision')}</Text>
          </PressableFeedback>
        </View>
      ) : null}
    </SafeAreaView>
  )
}
