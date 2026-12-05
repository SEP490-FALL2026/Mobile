import { Feather } from '@expo/vector-icons'
import { Redirect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { EmptyState } from '@/shared/ui/empty-state'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import { RefreshStatus, useRefreshFeedback } from '@/shared/ui/refresh-status'
import { Pagination } from '@/shared/ui/pagination'
import { SegmentedControl } from '@/shared/ui/segmented-control'

import { createNeedApprovalStyles } from '../components/need-approval-styles'
import { NeedQueueCard } from '../components/need-queue-card'
import { SpendSubmissionQueue } from '../components/spend-submission-queue'
import { useNeedQueue, useNeedQueueAvatars } from '../hooks/use-live-need-approvals'

type ManagerQueue = 'need' | 'spending'

export function LiveNeedApprovalsScreen({ initialQueue = 'need' }: { initialQueue?: ManagerQueue }) {
  const { colors: mobileColors } = useMobileTheme()
  const styles = createNeedApprovalStyles(mobileColors)
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const session = useSession()
  const [activeQueue, setActiveQueue] = useState<ManagerQueue>(initialQueue)
  const [page, setPage] = useState(1)
  const listScroll = useRef<ScrollView>(null)
  const queueRefresh = useRefreshFeedback()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const [logoutFailure, setLogoutFailure] = useState<unknown>()
  const profile = useAccountProfile()
  const isManager = profile.data?.roles.length === 1 && profile.data.roles[0] === 'MANAGER' && !profile.isError
  const hasScope = isManager && !!profile.data?.managerScope
  const [spendingHidden, setSpendingHidden] = useState(false)
  const showSpending = hasScope && !spendingHidden && activeQueue === 'spending'
  const queue = useNeedQueue(page, hasScope && !showSpending)
  const avatars = useNeedQueueAvatars(
    hasScope && !showSpending && !queue.isError
      ? (queue.data?.items.map((item) => item.requester.employeeId) ?? [])
      : []
  )

  const refetchProfile = profile.refetch
  const hideSpending = useCallback(() => {
    setSpendingHidden(true)
    setActiveQueue('need')
    void refetchProfile()
  }, [refetchProfile])

  async function logout() {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError(false)
    setLogoutFailure(undefined)
    try {
      await session.logout()
    } catch (failure) {
      setLogoutError(true)
      setLogoutFailure(failure)
    } finally {
      setLoggingOut(false)
    }
  }

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !isManager) return <Redirect href='/my-software' />
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      {hasScope ? (
        <View style={styles.workspaceHeader}>
          <Text accessibilityRole='header' style={styles.pageTitle}>
            {t('navigation.tab.live-need-approvals')}
          </Text>
          {!spendingHidden ? (
            <SegmentedControl
              options={[
                { label: t('manager.live.title'), value: 'need' },
                { label: t('manager.submission.title'), value: 'spending' }
              ]}
              value={activeQueue}
              onChange={setActiveQueue}
            />
          ) : null}
        </View>
      ) : null}
      {showSpending ? (
        <SpendSubmissionQueue onScopeLost={hideSpending} />
      ) : (
        <ScrollView
          ref={listScroll}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              onRefresh={() => void queueRefresh.refresh(queue.refetch)}
              refreshing={queueRefresh.state === 'loading'}
              tintColor={mobileColors.primary}
            />
          }
        >
          {logoutError ? (
            <ApiErrorNotice error={logoutFailure} fallback={t('licenses.live.logoutError')} style={styles.error} />
          ) : null}
          {(session.state === 'loading' || profile.isLoading) && !profile.isError ? (
            <Text accessibilityRole='progressbar' style={styles.muted}>
              {t('auth.profileLoading')}
            </Text>
          ) : null}
          {profile.isError ? (
            <View>
              <ApiErrorNotice error={profile.error} fallback={t('manager.live.profileError')} style={styles.error} />
              <PressableFeedback
                accessibilityRole='button'
                onPress={() => void profile.refetch()}
                style={styles.action}
              >
                <Text style={styles.link}>{t('licenses.live.retry')}</Text>
              </PressableFeedback>
              <PressableFeedback
                accessibilityRole='button'
                disabled={loggingOut}
                accessibilityState={{ disabled: loggingOut, busy: loggingOut }}
                onPress={() => void logout()}
                style={styles.action}
              >
                <Text style={styles.link}>{t('licenses.live.logout')}</Text>
              </PressableFeedback>
            </View>
          ) : null}
          {isManager ? (
            <View style={styles.queueHeader}>
              <View style={styles.titleBlock}>
                <Text style={styles.muted}>
                  {hasScope && queue.data
                    ? t('manager.live.assignedCount', {
                        count: queue.data.pagination.totalItems,
                        formattedCount: new Intl.NumberFormat(i18n.language).format(queue.data.pagination.totalItems)
                      })
                    : t('manager.live.scope')}
                </Text>
              </View>
              {hasScope ? (
                <PressableFeedback
                  accessibilityLabel={t('manager.live.refreshQueue')}
                  accessibilityRole='button'
                  accessibilityState={{ busy: queue.isFetching }}
                  disabled={queue.isFetching || queueRefresh.state === 'loading'}
                  onPress={() => void queueRefresh.refresh(queue.refetch)}
                  style={styles.iconButton}
                >
                  <Feather
                    accessibilityElementsHidden
                    color={mobileColors.primaryInk}
                    importantForAccessibility='no'
                    name='refresh-cw'
                    size={17}
                  />
                </PressableFeedback>
              ) : null}
            </View>
          ) : null}
          {isManager ? (
            <>
              <RefreshStatus
                failedLabel={t('common.refreshFailed')}
                doneLabel={t('common.refreshed')}
                loadingLabel={t('common.refreshing')}
                state={queueRefresh.state}
              />
              {!hasScope ? (
                <View style={styles.card}>
                  <Text accessibilityRole='alert' style={styles.error}>
                    {t('manager.live.noScope')}
                  </Text>
                  <PressableFeedback
                    accessibilityRole='button'
                    onPress={() => void profile.refetch()}
                    style={styles.action}
                  >
                    <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                  </PressableFeedback>
                </View>
              ) : null}
              {hasScope && (session.state === 'loading' || queue.isLoading) ? (
                <LoadingState label={t('manager.live.loading')} />
              ) : null}
              {hasScope && queue.isError ? (
                <View style={styles.card}>
                  <ApiErrorNotice error={queue.error} fallback={t('manager.live.queueError')} style={styles.error} />
                  <PressableFeedback
                    accessibilityRole='button'
                    onPress={() => void queue.refetch()}
                    style={styles.action}
                  >
                    <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                  </PressableFeedback>
                  {page > 1 ? (
                    <PressableFeedback
                      accessibilityRole='button'
                      onPress={() => setPage(page - 1)}
                      style={styles.action}
                    >
                      <Text style={styles.link}>{t('licenses.live.previous')}</Text>
                    </PressableFeedback>
                  ) : null}
                </View>
              ) : null}
              {hasScope && queue.data?.items.length === 0 ? <EmptyState title={t('manager.live.empty')} /> : null}
              {hasScope &&
                queue.data?.items.map((item) => (
                  <NeedQueueCard
                    key={item.stepId}
                    item={item}
                    avatarUrl={
                      avatars.data?.find((avatar) => avatar.employeeId === item.requester.employeeId)?.avatar?.url
                    }
                    onPress={(selected) =>
                      router.push({
                        pathname: '/live-need-approvals/[requestId]',
                        params: { requestId: selected.requestId }
                      })
                    }
                  />
                ))}
              {hasScope && queue.data && queue.data.pagination.totalPages > 1 ? (
                <Pagination
                  onChange={(next) => {
                    setPage(next)
                    listScroll.current?.scrollTo({ y: 0, animated: true })
                  }}
                  page={page}
                  totalPages={queue.data.pagination.totalPages}
                />
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}
