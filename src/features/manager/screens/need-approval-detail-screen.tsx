import { useNotice } from '@/shared/ui/notice-provider'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { useSession } from '@/shared/api/session-context'
import { RequestLatestReply, RequestTicketLabel } from '@/entities/access-request'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { BackButton } from '@/shared/ui/back-button'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { createNeedApprovalStyles } from '../components/need-approval-styles'
import { SimilarSeats } from '../components/similar-seats'
import { useAssignedNeedApproval, useNeedApproval } from '../hooks/use-live-need-approvals'
import { useGroupNeedLines } from '../hooks/use-group-need-lines'
import { formatCost, isDecidableNeedType, isOpenNeedStep } from '../model/need-decision.model'

// One assigned request: who asks for what and why, plus similar access they already hold. The decision is a
// separate screen. A reminder for a request that is not (or no longer) in the queue opens the plain request detail.
export function NeedApprovalDetailScreen({ requestId, source }: { requestId: string; source?: 'reminder' }) {
  const { colors: mobileColors } = useMobileTheme()
  const styles = createNeedApprovalStyles(mobileColors)
  const { t, i18n } = useTranslation()
  const showPopup = useNotice()
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const isManager = profile.data?.roles.length === 1 && profile.data.roles[0] === 'MANAGER' && !profile.isError
  const hasScope = isManager && !!profile.data?.managerScope
  const assigned = useAssignedNeedApproval(requestId, hasScope)
  const item = assigned.data
  const viewable = item?.stepKind === 'NEED' && (isDecidableNeedType(item.type) || item.type === 'GROUP_GRANT')
  const { detail } = useNeedApproval(viewable ? requestId : undefined, hasScope, false)
  const request = detail.data
  const group = request?.type === 'GROUP_GRANT'
  const lines = useGroupNeedLines(group ? requestId : undefined, hasScope && !detail.isError)
  const open = !!item && !!request && !detail.isError && isOpenNeedStep(request, item)
  const fallBackToRequest = source === 'reminder' && assigned.isSuccess && !assigned.isFetching && !item
  const unavailable = hasScope && assigned.isSuccess && !assigned.isFetching && !viewable && !fallBackToRequest
  const noticeShown = useRef(false)

  useFocusEffect(
    useCallback(() => {
      if (fallBackToRequest) router.replace({ pathname: '/live-requests/[requestId]', params: { requestId } })
    }, [fallBackToRequest, requestId, router])
  )

  useFocusEffect(
    useCallback(() => {
      if (!unavailable || noticeShown.current || session.state !== 'authenticated') return
      noticeShown.current = true
      goBackOr(router, '/live-need-approvals')
      showPopup(t('manager.live.notificationUnavailable'))
    }, [unavailable, router, session.state, t, showPopup])
  )

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !isManager) return <Redirect href='/my-software' />
  if (unavailable) return null

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/live-need-approvals')} />
        {profile.isError ? (
          <ApiErrorNotice error={profile.error} fallback={t('manager.live.profileError')} style={styles.error} />
        ) : isManager && !hasScope ? (
          <Text accessibilityRole='alert' style={styles.error}>
            {t('manager.live.noScope')}
          </Text>
        ) : !hasScope || assigned.isPending || (viewable && detail.isPending) || fallBackToRequest ? (
          <LoadingState label={t('manager.live.loading')} />
        ) : assigned.isError ? (
          <View style={styles.card}>
            <ApiErrorNotice
              error={assigned.error}
              fallback={t('manager.live.notificationError')}
              style={styles.error}
            />
            <PressableFeedback accessibilityRole='button' onPress={() => void assigned.refetch()} style={styles.action}>
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </View>
        ) : !viewable ? null : detail.isError || !request ? (
          <View style={styles.card}>
            <ApiErrorNotice error={detail.error} fallback={t('manager.live.detailError')} style={styles.error} />
            <PressableFeedback accessibilityRole='button' onPress={() => void detail.refetch()} style={styles.action}>
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </View>
        ) : (
          <>
            <View style={styles.titleBlock}>
              <Text accessibilityRole='header' style={styles.pageTitle}>
                {request.plan?.applicationName ?? request.proposal?.softwareName ?? t('requests.live.unnamed')}
              </Text>
              {request.plan ? (
                <Text style={styles.muted}>{t('licenses.live.plan', { plan: request.plan.planName })}</Text>
              ) : null}
            </View>
            {!open ? (
              <Text accessibilityRole='alert' style={styles.error}>
                {t('manager.live.stale')}
              </Text>
            ) : null}
            <RequestTicketLabel ticketRef={request.ticketRef} />
            <RequestLatestReply reply={request.latestReply} />
            <View style={styles.card}>
              <Text style={styles.label}>{t('requests.live.requester')}</Text>
              <Text style={styles.value}>{request.requester.fullName}</Text>
              {request.beneficiary ? (
                <>
                  <Text style={styles.label}>{t('requests.live.beneficiary')}</Text>
                  <Text style={styles.value}>{request.beneficiary.fullName}</Text>
                </>
              ) : null}
              <Text style={styles.label}>{t('manager.live.departmentLabel')}</Text>
              <Text style={styles.value}>{request.department.name}</Text>
              <Text style={styles.label}>{t('requests.live.reason')}</Text>
              <Text style={styles.value}>{request.businessReason}</Text>
              <Text style={styles.label}>{t('requests.live.term')}</Text>
              <Text style={styles.value}>
                {request.termMonths === null
                  ? t('manager.live.noTerm')
                  : t('requests.live.months', {
                      months: new Intl.NumberFormat(i18n.language).format(request.termMonths)
                    })}
              </Text>
              <Text style={styles.label}>{t('manager.live.cost')}</Text>
              <Text style={styles.value}>
                {request.pricing.status === 'NOT_APPLICABLE'
                  ? t('manager.live.costNotApplicable')
                  : request.pricing.status === 'MISSING'
                    ? t('manager.live.costMissing')
                    : (formatCost(request.pricing.amount, i18n.language) ?? t('manager.live.costUnavailable'))}
              </Text>
            </View>
            {group ? (
              <View style={styles.card}>
                <Text accessibilityRole='header' style={styles.name}>
                  {t('manager.live.group.title')}
                </Text>
                <Text style={styles.muted}>{t('manager.live.group.note')}</Text>
                {lines.isLoading ? <LoadingState label={t('manager.live.group.loading')} /> : null}
                {lines.isError ? (
                  <>
                    <ApiErrorNotice error={lines.error} fallback={t('manager.live.group.error')} />
                    <PressableFeedback
                      accessibilityRole='button'
                      onPress={() => void lines.refetch()}
                      style={styles.action}
                    >
                      <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                    </PressableFeedback>
                  </>
                ) : (
                  lines.data?.map((line) => (
                    <View style={styles.titleBlock} key={line.employee.employeeId}>
                      <Text style={styles.value}>{line.employee.fullName}</Text>
                      <Text style={styles.muted}>{t(`manager.live.group.states.${line.state}`)}</Text>
                      {line.cost ? <Text style={styles.muted}>{formatCost(line.cost, i18n.language)}</Text> : null}
                    </View>
                  ))
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <SimilarSeats requestId={request.id} />
              </View>
            )}
          </>
        )}
      </ScrollView>
      {open && !group ? (
        <View style={styles.footer}>
          <PressableFeedback
            accessibilityRole='button'
            onPress={() => router.push({ pathname: '/live-need-approvals/[requestId]/decide', params: { requestId } })}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>{t('manager.live.makeDecision')}</Text>
          </PressableFeedback>
        </View>
      ) : null}
    </SafeAreaView>
  )
}
