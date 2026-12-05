import { Redirect, useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { EmptyState } from '@/shared/ui/empty-state'
import { LoadingState } from '@/shared/ui/loading-state'
import { Pagination } from '@/shared/ui/pagination'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { GhostSeatQueueFacts } from '../components/ghost-seat-queue-facts'
import { createNeedApprovalStyles } from '../components/need-approval-styles'
import { useGhostSeatAccess, useGhostSeatQueue } from '../hooks/use-ghost-seats'

export function GhostSeatQueueScreen() {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const [page, setPage] = useState(1)
  const { session, profile, permitted } = useGhostSeatAccess()
  const queue = useGhostSeatQueue(page, permitted)
  const number = new Intl.NumberFormat(i18n.language)
  const failed = profile.isError || queue.isError
  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !permitted) return <Redirect href='/home' />
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={queue.isRefetching}
            onRefresh={() => {
              if (permitted) void queue.refetch()
            }}
          />
        }
      >
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/manager-overview')} />
        <Text accessibilityRole='header' style={styles.pageTitle}>
          {t('manager.ghost.title')}
        </Text>
        {failed ? (
          <>
            <ApiErrorNotice error={profile.error ?? queue.error} fallback={t('manager.ghost.queueError')} />
            <PressableFeedback
              accessibilityRole='button'
              style={styles.outline}
              onPress={() => void (profile.isError ? profile.refetch() : queue.refetch())}
            >
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : queue.data ? (
          <>
            {queue.data.items.length === 0 ? (
              <EmptyState title={t('manager.ghost.empty')} />
            ) : (
              <Text style={styles.muted}>
                {t('manager.ghost.holderCount', {
                  count: queue.data.holderCount,
                  number: number.format(queue.data.holderCount)
                })}
              </Text>
            )}
            {queue.data.items.map((item, index, items) => (
              <PressableFeedback
                accessibilityLabel={t('manager.ghost.open', {
                  name: item.application.applicationName,
                  holder: item.holder.fullName
                })}
                accessibilityRole='button'
                key={item.id}
                onPress={() =>
                  router.push({ pathname: '/ghost-seats/[recommendationId]', params: { recommendationId: item.id } })
                }
                style={styles.card}
              >
                {item.holder.employeeId !== items[index - 1]?.holder.employeeId ? (
                  <Text style={styles.name}>
                    {item.holder.fullName} · {item.holder.employeeCode}
                  </Text>
                ) : null}
                <Text style={styles.value}>
                  {item.application.applicationName} · {item.plan.planName}
                </Text>
                <GhostSeatQueueFacts item={item} />
              </PressableFeedback>
            ))}
            <Pagination page={page} totalPages={queue.data.pagination.totalPages} onChange={setPage} />
          </>
        ) : (
          <LoadingState label={t('manager.ghost.loading')} />
        )}
      </ScrollView>
    </SafeAreaView>
  )
}
