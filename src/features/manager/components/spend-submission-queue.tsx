import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, Text, View } from 'react-native'

import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { EmptyState } from '@/shared/ui/empty-state'
import { LoadingState } from '@/shared/ui/loading-state'
import { Pagination } from '@/shared/ui/pagination'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { useSpendQueue } from '../hooks/use-spend-submission'
import { canConfirmSpendReserve, canSubmitSpendItem } from '../model/spend-submission.model'
import { createNeedApprovalStyles } from './need-approval-styles'
import { SpendQueueItem } from './spend-queue-item'

export function SpendSubmissionQueue() {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string[]>([])
  const scroll = useRef<ScrollView>(null)
  const queue = useSpendQueue(page, true)
  const items = !queue.isError ? (queue.data?.items ?? []) : []
  const ids = items
    .filter((item) => canSubmitSpendItem(item) && selected.includes(item.requestId))
    .map((item) => item.requestId)
  const canReview = ids.length > 0 && !queue.isFetching

  function changePage(next: number) {
    setSelected([])
    setPage(next)
    scroll.current?.scrollTo({ y: 0, animated: true })
  }

  function openReview(requestIds: string[], reserve = false) {
    router.push({
      pathname: '/spend-submission/review',
      params: { ids: requestIds.join(','), page: String(page), ...(reserve ? { reserve: '1' } : {}) }
    })
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={queue.isFetching && !queue.isLoading}
            onRefresh={() => void queue.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={styles.muted}>{t('manager.submission.subtitle')}</Text>
        {queue.isLoading ? <LoadingState label={t('manager.submission.loading')} /> : null}
        {queue.isError ? (
          <View style={styles.card}>
            <ApiErrorNotice error={queue.error} fallback={t('manager.submission.loadError')} />
            <PressableFeedback accessibilityRole='button' onPress={() => void queue.refetch()} style={styles.action}>
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </View>
        ) : null}
        {queue.data && !queue.isError && items.length === 0 ? (
          <EmptyState title={t('manager.submission.empty')} />
        ) : null}
        {items.map((item) => (
          <SpendQueueItem
            key={item.requestId}
            item={item}
            onOpen={() =>
              router.push({
                pathname: '/live-requests/[requestId]',
                params: { requestId: item.requestId, source: 'spending' }
              })
            }
            checked={ids.includes(item.requestId)}
            disabled={queue.isFetching || !canSubmitSpendItem(item)}
            onToggle={() =>
              setSelected((previous) =>
                previous.includes(item.requestId)
                  ? previous.filter((id) => id !== item.requestId)
                  : [...previous, item.requestId]
              )
            }
            onReserve={
              !queue.isFetching && canConfirmSpendReserve(item) ? () => openReview([item.requestId], true) : undefined
            }
          />
        ))}
        {page > 1 && items.length === 0 ? (
          <PressableFeedback accessibilityRole='button' onPress={() => changePage(1)} style={styles.outline}>
            <Text style={styles.link}>{t('manager.submission.firstPage')}</Text>
          </PressableFeedback>
        ) : queue.data ? (
          <Pagination
            page={page}
            totalPages={queue.data.pagination.totalPages}
            onChange={changePage}
            disabled={queue.isFetching}
          />
        ) : null}
      </ScrollView>
      {items.some(canSubmitSpendItem) ? (
        <View style={styles.footer}>
          <PressableFeedback
            accessibilityRole='button'
            disabled={!canReview}
            accessibilityState={{ disabled: !canReview }}
            onPress={() => openReview(ids)}
            style={[styles.primary, !canReview && styles.disabled]}
          >
            <Text style={styles.primaryText}>
              {ids.length ? t('manager.submission.reviewCount', { count: ids.length }) : t('manager.submission.pick')}
            </Text>
          </PressableFeedback>
        </View>
      ) : null}
    </View>
  )
}
