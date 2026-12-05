import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, Text, View } from 'react-native'

import { apiErrorInfo } from '@/shared/api/api-error'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { EmptyState } from '@/shared/ui/empty-state'
import { LoadingState } from '@/shared/ui/loading-state'
import { Pagination } from '@/shared/ui/pagination'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { useSpendQueue } from '../hooks/use-spend-submission'
import { createNeedApprovalStyles } from './need-approval-styles'
import { SpendQueueItem } from './spend-queue-item'

export function SpendSubmissionQueue({ onScopeLost }: { onScopeLost: () => void }) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const [page, setPage] = useState(1)
  const scroll = useRef<ScrollView>(null)
  const queue = useSpendQueue(page, true)
  const items = !queue.isError ? (queue.data?.items ?? []) : []
  const scopeLost = queue.isError && apiErrorInfo(queue.error).code === 'SPEND.NOT_HEAD'
  useEffect(() => {
    if (scopeLost) onScopeLost()
  }, [scopeLost, onScopeLost])

  function changePage(next: number) {
    setPage(next)
    scroll.current?.scrollTo({ y: 0, animated: true })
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
                pathname: '/spend-submission/review',
                params: { requestId: item.requestId, page: String(page) }
              })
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
    </View>
  )
}
