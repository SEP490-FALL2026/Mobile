import { useNotice } from '@/shared/ui/notice-provider'
import { Feather } from '@expo/vector-icons'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { EmptyState } from '@/shared/ui/empty-state'
import { RefreshStatus, useRefreshFeedback } from '@/shared/ui/refresh-status'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import type { NotificationListResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/notifications'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { IconBadge } from '@/shared/ui/icon-badge'
import { Pagination } from '@/shared/ui/pagination'

import { useNotificationReadError } from '../components/notification-read-error-provider'
import { useLiveInbox } from '../hooks/use-live-inbox'
import { useNotificationAvailability } from '../hooks/use-notification-availability'
import { notificationDestination, type NotificationDestination } from '../model/notification-destination'

export function LiveInboxScreen() {
  const { colors: mobileColors } = useMobileTheme()
  const styles = createStyles(mobileColors)
  const { t, i18n } = useTranslation()
  const showPopup = useNotice()
  const pull = useRefreshFeedback()
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const [page, setPage] = useState(1)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const listScroll = useRef<ScrollView>(null)
  const opening = useRef(false)
  const mounted = useRef(true)
  const focusVersion = useRef(0)
  useFocusEffect(
    useCallback(() => {
      mounted.current = true
      setOpeningId(null)
      return () => {
        mounted.current = false
        focusVersion.current += 1
        opening.current = false
      }
    }, [])
  )
  const { list, count, markRead } = useLiveInbox(page)
  const showReadError = useNotificationReadError()
  const resolveDestination = useNotificationAvailability()

  function showNotice(message: string) {
    showPopup(message)
  }

  function navigate(target: NotificationDestination) {
    switch (target.type) {
      case 'request':
        router.push({ pathname: '/live-requests/[requestId]', params: { requestId: target.requestId } })
        break
      case 'manager':
        router.push({
          pathname: '/live-need-approvals/[requestId]',
          params: { requestId: target.requestId, ...(target.source === 'reminder' ? { source: 'reminder' } : {}) }
        })
        break
      case 'spending':
        router.push({ pathname: '/spending-approvals/[requestId]', params: { requestId: target.requestId } })
        break
      case 'spending-queue':
        router.push('/spending-approvals')
        break
      case 'software':
        router.push(
          target.planId || target.newPlanId
            ? { pathname: '/my-software', params: { planId: target.planId, newPlanId: target.newPlanId } }
            : '/my-software'
        )
        break
      case 'software-detail':
        router.push({ pathname: '/my-software/[softwareId]', params: { softwareId: target.assignmentId } })
        break
      case 'return-status':
        router.push({
          pathname: '/return-requests/[returnRequestId]',
          params: { returnRequestId: target.returnRequestId }
        })
        break
      case 'ghost-queue':
        router.push('/ghost-seats')
        break
      case 'ghost-detail':
        router.push({
          pathname: '/ghost-seats/[recommendationId]',
          params: { recommendationId: target.recommendationId }
        })
        break
      case 'submit-spending':
        router.push({ pathname: '/spend-submission/review', params: { requestId: target.requestId } })
        break
      case 'budget':
        router.push({
          pathname: '/mobile-budget',
          params: { view: target.view, id: target.id, year: target.year, costCenterId: target.costCenterId }
        })
        break
      case 'web':
        showNotice(t('inbox.live.webOnly'))
        break
      case 'published-policy':
        router.push({ pathname: '/published-policy/[code]', params: { code: target.code } })
        break
    }
  }

  async function open(item: NotificationListResponseDtoDataItemsItem) {
    if (opening.current || markRead.isPending) return
    opening.current = true
    setOpeningId(item.id)
    const version = focusVersion.current
    const stillHere = () => mounted.current && focusVersion.current === version
    const target = notificationDestination(item, !profile.isError ? profile.data : undefined)
    try {
      if (!item.readAt) {
        try {
          await markRead.mutateAsync(item.id)
        } catch (failure) {
          showReadError(failure)
        }
      }
      if (!stillHere()) return
      const destination = await resolveDestination(target)
      if (!stillHere()) return
      if (destination.type === 'notice') showNotice(t(destination.messageKey))
      else navigate(destination)
    } catch {
      if (stillHere()) showNotice(t('inbox.live.openError'))
    } finally {
      if (stillHere()) {
        opening.current = false
        setOpeningId(null)
      }
    }
  }

  if (session.state === 'anonymous') return <Redirect href='/' />

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <View style={styles.screen}>
        <ScrollView
          ref={listScroll}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              onRefresh={() =>
                void pull.refresh(async () => {
                  const results = await Promise.all([list.refetch(), count.refetch()])
                  return { isError: results.some((result) => result.isError) }
                })
              }
              refreshing={pull.state === 'loading'}
              tintColor={mobileColors.primary}
            />
          }
        >
          <RefreshStatus
            doneLabel={t('common.refreshed')}
            failedLabel={t('common.refreshFailed')}
            loadingLabel={t('common.refreshing')}
            showLoading={false}
            state={pull.state}
          />
          <View style={styles.titleBlock}>
            <Text accessibilityRole='header' style={styles.pageTitle}>
              {t('inbox.title')}
            </Text>
            <Text style={styles.muted}>
              {count.data !== undefined
                ? t('inbox.live.unreadCount', {
                    count: count.data,
                    formattedCount: new Intl.NumberFormat(i18n.language).format(count.data)
                  })
                : t('inbox.live.countUnavailable')}
            </Text>
          </View>
          {count.isError ? (
            <PressableFeedback accessibilityRole='button' onPress={() => void count.refetch()} style={styles.action}>
              <ApiErrorNotice error={count.error} fallback={t('inbox.live.countError')} style={styles.muted} />
              <Text style={styles.actionText}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          ) : null}
          <PressableFeedback
            accessibilityRole='button'
            accessibilityLabel={t('inbox.live.markAll')}
            accessibilityState={{ disabled: markRead.isPending || count.data === 0, busy: markRead.isPending }}
            disabled={markRead.isPending || count.data === 0}
            onPress={() => markRead.mutate(null)}
            style={[styles.action, (markRead.isPending || count.data === 0) && styles.disabled]}
          >
            <Feather
              accessibilityElementsHidden
              importantForAccessibility='no'
              name='check-circle'
              size={16}
              color={mobileColors.primaryInk}
            />
            <Text style={styles.actionText}>{t('inbox.live.markAll')}</Text>
          </PressableFeedback>
          {markRead.isError && markRead.variables === null ? (
            <ApiErrorNotice error={markRead.error} fallback={t('inbox.live.writeError')} style={styles.error} />
          ) : null}
          {session.state === 'loading' || list.isLoading ? <LoadingState label={t('inbox.live.loading')} /> : null}
          {list.isError ? (
            <View style={styles.card}>
              <ApiErrorNotice error={list.error} fallback={t('inbox.live.loadError')} style={styles.error} />
              <PressableFeedback accessibilityRole='button' onPress={() => void list.refetch()} style={styles.action}>
                <Text style={styles.actionText}>{t('licenses.live.retry')}</Text>
              </PressableFeedback>
              {page > 1 ? (
                <PressableFeedback accessibilityRole='button' onPress={() => setPage(page - 1)} style={styles.action}>
                  <Text style={styles.actionText}>{t('licenses.live.previous')}</Text>
                </PressableFeedback>
              ) : null}
            </View>
          ) : null}
          {list.data?.items.length === 0 ? <EmptyState title={t('inbox.live.empty')} /> : null}
          {list.data?.items.map((item) => {
            const codes = [
              'REQUEST_SUBMITTED',
              'REQUEST_GRANTED',
              'REQUEST_NEED_APPROVED',
              'REQUEST_NEED_REJECTED',
              'REQUEST_SPEND_APPROVED',
              'REQUEST_SPEND_REJECTED',
              'STEP_ASSIGNED',
              'REQUEST_WITHDRAWN',
              'HANDOVER_REQUIRED',
              'LICENSE_EXPIRY_REMINDER',
              'RENEWAL_WINDOW_OPENED',
              'REVOCATION_UPCOMING',
              'REVOCATION_CANCELLED',
              'TRANSFER_RIGHTS_REVOKING'
            ] as const
            const code = codes.find((value) => value === item.code)
            const date = new Date(item.createdAt)
            const spendingBatch = item.code === 'SPEND_BATCH_SUBMITTED'
            const sentCount = item.params.sentCount
            const title = spendingBatch
              ? t('inbox.live.spendingAssigned.title')
              : typeof item.title === 'string' && item.title.trim()
                ? item.title
                : code
                  ? t(`inbox.live.codes.${code}`)
                  : t('inbox.live.newNotification')
            let message = item.message
            if (spendingBatch) {
              if (sentCount === 1) message = t('inbox.live.spendingAssigned.single')
              else if (typeof sentCount === 'number' && Number.isSafeInteger(sentCount) && sentCount > 1) {
                message = t('inbox.live.spendingAssigned.multiple', {
                  formattedCount: new Intl.NumberFormat(i18n.language).format(sentCount)
                })
              } else message = t('inbox.live.spendingAssigned.unknownCount')
            }
            return (
              <PressableFeedback
                key={item.id}
                accessibilityRole='button'
                accessibilityLabel={t('inbox.live.openNamed', {
                  name: title
                })}
                accessibilityState={{ disabled: markRead.isPending || openingId !== null, busy: openingId === item.id }}
                disabled={markRead.isPending || openingId !== null}
                onPress={() => void open(item)}
                style={[styles.card, !item.readAt && styles.unread]}
              >
                <View style={styles.itemHeader}>
                  <IconBadge
                    name={item.readAt ? 'bell' : 'bell-ringing'}
                    size={40}
                    tone={item.readAt ? 'blue' : 'pink'}
                  />
                  <View style={styles.itemCopy}>
                    <Text style={styles.itemTitle}>{title}</Text>
                    {openingId === item.id ? (
                      <Text accessibilityRole='progressbar' style={styles.muted}>
                        {t('inbox.live.opening')}
                      </Text>
                    ) : null}
                    {typeof message === 'string' && message.length > 0 ? (
                      <Text style={styles.muted}>{message}</Text>
                    ) : null}
                    <View style={styles.readStatus}>
                      {!item.readAt ? (
                        <View accessibilityElementsHidden importantForAccessibility='no' style={styles.unreadDot} />
                      ) : null}
                      <Text style={!item.readAt ? styles.unreadText : styles.muted}>
                        {item.readAt ? t('inbox.live.read') : t('inbox.live.unread')}
                      </Text>
                    </View>
                    <Text style={styles.muted}>
                      {Number.isNaN(date.getTime())
                        ? t('licenses.live.dateUnavailable')
                        : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(
                            date
                          )}
                    </Text>
                  </View>
                </View>
              </PressableFeedback>
            )
          })}
          {list.data && list.data.pagination.totalPages > 1 ? (
            <Pagination
              onChange={(next) => {
                setPage(next)
                listScroll.current?.scrollTo({ y: 0, animated: true })
              }}
              page={page}
              totalPages={list.data.pagination.totalPages}
            />
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  )
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    titleBlock: { gap: 4 },
    pageTitle: { color: mobileColors.foreground, fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
    safe: {
      flex: 1,
      backgroundColor: mobileColors.background,
      experimental_backgroundImage: mobileColors.backgroundGradient
    },
    screen: { flex: 1 },
    content: { padding: 20, gap: 14, paddingBottom: 24 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 20,
      borderCurve: 'continuous',
      borderRadius: 22,
      backgroundColor: mobileColors.primarySoft
    },
    heading: { flex: 1, gap: 4 },
    headerIcon: {
      width: 44,
      height: 44,
      borderCurve: 'continuous',
      borderRadius: 16,
      backgroundColor: mobileColors.surface,
      alignItems: 'center',
      justifyContent: 'center'
    },
    kicker: {
      color: mobileColors.primaryInk,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1,
      textTransform: 'uppercase'
    },
    title: { color: mobileColors.foreground, fontSize: 25, fontWeight: '700' },
    headerSubtitle: { color: mobileColors.foreground, fontSize: 13, lineHeight: 19 },
    muted: { color: mobileColors.muted, fontSize: 13, lineHeight: 19 },
    card: {
      backgroundColor: mobileColors.white,
      borderColor: mobileColors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 20,
      padding: 18,
      gap: 8
    },
    unread: { borderColor: mobileColors.primary, backgroundColor: mobileColors.surfaceSubtle },
    itemHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    itemCopy: { flex: 1, minWidth: 0, gap: 3 },
    readStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    unreadDot: {
      width: 7,
      height: 7,
      borderCurve: 'continuous',
      borderRadius: 4,
      backgroundColor: mobileColors.primary
    },
    unreadText: { color: mobileColors.primaryInk, fontSize: 13, fontWeight: '700' },
    itemActions: { gap: 0 },
    itemTitle: { color: mobileColors.foreground, fontSize: 15, fontWeight: '700' },
    action: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 },
    actionText: { color: mobileColors.primaryInk, fontWeight: '700' },
    disabled: { opacity: 0.4 },
    error: { color: mobileColors.danger, fontSize: 13 }
  })
