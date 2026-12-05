import { Feather } from '@expo/vector-icons'
import { Redirect, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { SoftwareIcon } from '@/entities/software'
import { RequestLatestReply, RequestTicketLabel } from '@/entities/access-request'
import { BackButton } from '@/shared/ui/back-button'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import { mayCreateRequest } from '@/shared/api/request-eligibility'
import { apiErrorInfo } from '@/shared/api/api-error'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { isUuid } from '@/shared/lib/is-uuid'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'

import { LiveRequestStatus } from '../components/live-request-status'
import { LiveRequestType } from '../components/live-request-type'
import { RequestApprovalRoute } from '../components/request-approval-route'
import { PlanSwitchPrice } from '../components/request-plan-switch'
import {
  RequestWithdrawButton,
  RequestWithdrawDialog,
  RequestWithdrawResult
} from '../components/request-withdraw-panel'
import { useLiveRequest } from '../hooks/use-live-requests'
import { useRequestWithdraw } from '../hooks/use-request-withdraw'
import { useRequestWithdrawalEligibility } from '../hooks/use-request-withdrawal-eligibility'
import { formatRequestDate, formatRequestMoney } from '../model/request-display'
import { approvalRoute, canOfferWithdrawal, canRequestAgain } from '../model/request-detail.model'

export function LiveRequestDetailsScreen({
  requestId,
  fromSpending = false
}: {
  requestId: string
  fromSpending?: boolean
}) {
  const { colors: mobileColors } = useMobileTheme()
  const styles = createStyles(mobileColors)
  const { t, i18n } = useTranslation()
  const session = useSession()
  const router = useRouter()
  const profile = useAccountProfile()
  const query = useLiveRequest(requestId)
  const withdraw = useRequestWithdraw(requestId)
  const data = query.isError ? undefined : query.data
  const notFound =
    typeof query.error === 'object' && query.error !== null && 'status' in query.error && query.error.status === 404
  const request = data && 'request' in data ? data.request : undefined
  const draft = data && 'draft' in data ? data.draft : undefined
  const submitted = request ? new Date(request.submittedAt) : null
  const expectedEnd = request?.expectedEndDate ? new Date(`${request.expectedEndDate}T00:00:00.000Z`) : null
  const name = request?.plan?.applicationName ?? request?.proposal?.softwareName ?? t('requests.live.unnamed')
  const money = (value: { amount: string; currency: string }) =>
    formatRequestMoney(value, i18n.language, t('requests.createLive.reviewDetails.amountUnavailable'))
  const eligibility = useRequestWithdrawalEligibility(fromSpending ? undefined : request, profile.data?.employee.id)
  const canWithdraw =
    !fromSpending &&
    !!request &&
    !eligibility.isFetching &&
    !eligibility.isError &&
    canOfferWithdrawal(request, profile.data?.employee.id, eligibility.data) &&
    !withdraw.withdrawal.isSuccess &&
    !withdraw.withdrawal.isError
  const withdrawalError = apiErrorInfo(withdraw.withdrawal.error)
  const fields = withdrawalError.details
  const returnAssignmentId =
    typeof fields === 'object' && fields !== null && 'assignmentId' in fields && isUuid(fields.assignmentId)
      ? fields.assignmentId
      : undefined
  const canReturnAfterWithdrawal =
    withdrawalError.status === 409 &&
    (withdrawalError.code === 'ACCESS_REQUEST.GRANT_COMPLETED' ||
      (withdrawalError.code === 'ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION' &&
        (request?.state === 'COMPLETED' ||
          (typeof fields === 'object' && fields !== null && 'state' in fields && fields.state === 'COMPLETED')))) &&
    !profile.isError &&
    mayCreateRequest(profile.data) &&
    !!request?.beneficiary &&
    request.beneficiary.employeeId === profile.data?.employee.id

  if (session.state === 'anonymous') return <Redirect href='/' />
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <BackButton
            label={t('common.back')}
            onPress={() => {
              if (withdraw.inFlight) return
              goBackOr(
                router,
                fromSpending ? { pathname: '/live-need-approvals', params: { queue: 'spending' } } : '/live-requests'
              )
            }}
          />
          {canWithdraw ? <RequestWithdrawButton flow={withdraw} /> : null}
        </View>
        <Text accessibilityRole='header' style={styles.title}>
          {t(fromSpending ? 'manager.submission.detailsTitle' : 'requests.live.detailsTitle')}
        </Text>
        {session.state === 'loading' || query.isLoading ? (
          <Text accessibilityRole='progressbar' style={styles.muted}>
            {t('requests.live.loading')}
          </Text>
        ) : null}
        {query.isError ? (
          <View style={styles.card}>
            <ApiErrorNotice
              error={query.error}
              fallback={t(notFound ? 'requests.live.detailNotFound' : 'requests.live.detailError')}
              style={styles.error}
            />
            <PressableFeedback accessibilityRole='button' onPress={() => void query.refetch()} style={styles.action}>
              <Text style={styles.actionText}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </View>
        ) : null}
        {request ? (
          <>
            <View style={styles.card}>
              <View style={styles.identity}>
                <SoftwareIcon name={name} />
                <View style={styles.identityCopy}>
                  <Text style={styles.name}>{name}</Text>
                  {request.plan ? (
                    <Text style={styles.muted}>{t('licenses.live.plan', { plan: request.plan.planName })}</Text>
                  ) : null}
                </View>
              </View>
              <View style={styles.statusRow}>
                <LiveRequestStatus state={request.state} />
                <LiveRequestType type={request.type} />
              </View>
              <RequestTicketLabel ticketRef={request.ticketRef} />
              {request.type === 'GROUP_GRANT' ? (
                <Text style={styles.muted}>
                  {t('requests.live.lineCount', {
                    count: request.lineCount,
                    formattedCount: new Intl.NumberFormat(i18n.language).format(request.lineCount)
                  })}
                </Text>
              ) : null}
            </View>
            <View style={styles.card}>
              <Text accessibilityRole='header' style={styles.sectionTitle}>
                {t('requests.live.informationHeading')}
              </Text>
              <Text style={styles.label}>{t('requests.live.reason')}</Text>
              <Text style={styles.value}>{request.businessReason}</Text>
              <Text style={styles.label}>{t('requests.live.endDate')}</Text>
              <Text style={styles.value}>
                {expectedEnd
                  ? Number.isNaN(expectedEnd.getTime())
                    ? t('licenses.live.dateUnavailable')
                    : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                        expectedEnd
                      )
                  : t('requests.live.noEndDate')}
              </Text>
              <Text style={styles.label}>{t('requests.live.requester')}</Text>
              <Text style={styles.value}>{request.requester.fullName}</Text>
              {request.beneficiary ? (
                <>
                  <Text style={styles.label}>{t('requests.live.beneficiary')}</Text>
                  <Text style={styles.value}>{request.beneficiary.fullName}</Text>
                </>
              ) : null}
              <Text style={styles.muted}>
                {t('requests.live.submitted', {
                  date:
                    submitted && !Number.isNaN(submitted.getTime())
                      ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(
                          submitted
                        )
                      : t('licenses.live.dateUnavailable')
                })}
              </Text>
              {request.needDecision?.reason ? (
                <>
                  <Text style={styles.label}>{t('requests.live.needReason')}</Text>
                  <Text style={styles.value}>{request.needDecision.reason}</Text>
                </>
              ) : null}
              {request.spend?.refusalReason ? (
                <>
                  <Text style={styles.label}>{t('requests.live.spendReason')}</Text>
                  <Text style={styles.value}>{request.spend.refusalReason}</Text>
                </>
              ) : null}
              {request.spend?.blockedReasons.map((reason) => (
                <Text key={reason} style={styles.muted}>
                  {t(`manager.submission.reason.${reason}`)}
                </Text>
              ))}
              {request.spend?.reserveDraw ? (
                <Text style={styles.muted}>
                  {t('manager.submission.reserveDraw', { amount: money(request.spend.reserveDraw) })}
                </Text>
              ) : null}
              {request.spend?.reserveDrawCap ? (
                <Text style={styles.muted}>
                  {t('manager.submission.reserveDrawCap', { amount: money(request.spend.reserveDrawCap) })}
                </Text>
              ) : null}
              {request.pricing.status === 'MISSING' ? (
                <Text style={styles.muted}>{t('requests.createLive.reviewDetails.priceMissing')}</Text>
              ) : request.pricing.status === 'NOT_APPLICABLE' ? (
                <Text style={styles.muted}>{t('requests.createLive.reviewDetails.priceNotApplicable')}</Text>
              ) : request.cost ? (
                <>
                  <Text style={styles.value}>
                    {t('requests.createLive.reviewDetails.currentYear', {
                      year: new Intl.NumberFormat(i18n.language, { useGrouping: false }).format(
                        request.cost.currentYear.year
                      ),
                      amount: money(request.cost.currentYear.amount)
                    })}
                  </Text>
                  {request.cost.nextYear ? (
                    <Text style={styles.muted}>
                      {t('requests.createLive.reviewDetails.nextYear', {
                        date: formatRequestDate(
                          request.cost.nextYear.from,
                          i18n.language,
                          t('licenses.live.dateUnavailable')
                        ),
                        amount: money(request.cost.nextYear.amount)
                      })}
                    </Text>
                  ) : null}
                </>
              ) : null}
              {request.withdrawal?.reason ? (
                <>
                  <Text style={styles.label}>{t('requests.live.withdrawalReason')}</Text>
                  <Text style={styles.value}>{request.withdrawal.reason}</Text>
                </>
              ) : null}
            </View>
            {request.planSwitch ? (
              <View style={styles.card}>
                <Text accessibilityRole='header' style={styles.sectionTitle}>
                  {t('requests.planSwitch.replaces', { plan: request.planSwitch.fromPlan.name })}
                </Text>
                <PlanSwitchPrice
                  price={request.planSwitch.fromMonthlyPrice}
                  paidThroughOn={request.planSwitch.fromPaidThroughOn}
                />
                {request.planSwitch.outcome ? (
                  <Text style={styles.value}>{t(`requests.planSwitch.outcome.${request.planSwitch.outcome}`)}</Text>
                ) : null}
              </View>
            ) : null}
            <RequestLatestReply reply={request.latestReply} />
            <RequestApprovalRoute steps={approvalRoute(request)} />
            {eligibility.isError ? (
              <View style={styles.card}>
                <ApiErrorNotice
                  error={eligibility.error}
                  fallback={t('requests.live.withdrawalEligibilityError')}
                  style={styles.error}
                />
                <PressableFeedback
                  accessibilityRole='button'
                  onPress={() => void eligibility.refetch()}
                  style={styles.action}
                >
                  <Text style={styles.actionText}>{t('licenses.live.retry')}</Text>
                </PressableFeedback>
              </View>
            ) : null}
            {request.state === 'AWAITING_REQUESTER_REVISION' ? (
              <View accessibilityRole='alert' style={styles.card}>
                <Text style={styles.value}>{t('requests.live.revisionWebOnly')}</Text>
              </View>
            ) : null}
            <RequestWithdrawResult flow={withdraw} />
            {canReturnAfterWithdrawal ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() =>
                  router.push(
                    returnAssignmentId
                      ? {
                          pathname: '/my-software/actions/[softwareId]',
                          params: {
                            softwareId: returnAssignmentId,
                            action: 'return',
                            fromRequestId: request.id
                          }
                        }
                      : { pathname: '/my-software', params: { planId: request.plan?.planId } }
                  )
                }
              >
                <Text style={styles.actionText}>
                  {t(returnAssignmentId ? 'licenses.live.actions.return' : 'licenses.screenTitle')}
                </Text>
              </PressableFeedback>
            ) : null}
            {!fromSpending && canRequestAgain(request) && request.plan && mayCreateRequest(profile.data) ? (
              <PressableFeedback
                accessibilityRole='button'
                accessibilityLabel={t('requests.live.requestAgainNamed', { name })}
                onPress={() =>
                  router.push({
                    pathname: '/live-request-create',
                    params: {
                      applicationId: request.plan?.applicationId,
                      applicationName: request.plan?.applicationName,
                      planId: request.plan?.planId
                    }
                  })
                }
                style={styles.action}
              >
                <Text style={styles.actionText}>{t('requests.live.requestAgain')}</Text>
              </PressableFeedback>
            ) : null}
            <PressableFeedback
              accessibilityLabel={t('requests.live.openHistory')}
              accessibilityRole='button'
              onPress={() =>
                router.push({ pathname: '/live-requests/[requestId]/history', params: { requestId: request.id } })
              }
              style={[styles.card, styles.linkRow]}
            >
              <Feather
                accessibilityElementsHidden
                color={mobileColors.primaryInk}
                importantForAccessibility='no'
                name='clock'
                size={18}
              />
              <Text style={styles.linkRowText}>{t('requests.live.openHistory')}</Text>
              <Feather
                accessibilityElementsHidden
                color={mobileColors.muted}
                importantForAccessibility='no'
                name='chevron-right'
                size={20}
              />
            </PressableFeedback>
          </>
        ) : null}
        {draft ? (
          <View style={styles.card}>
            <Text style={styles.name}>{t('requests.live.draft')}</Text>
            <Text style={styles.muted}>{t('requests.live.draftNote')}</Text>
          </View>
        ) : null}
      </ScrollView>
      {withdraw.confirming ? <RequestWithdrawDialog flow={withdraw} available={canWithdraw} /> : null}
    </SafeAreaView>
  )
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    topBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
    safe: {
      flex: 1,
      backgroundColor: mobileColors.background,
      experimental_backgroundImage: mobileColors.backgroundGradient
    },
    content: { padding: 20, paddingBottom: 24, gap: 14 },
    action: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
    actionText: { color: mobileColors.primaryInk, fontWeight: '700' },
    title: { color: mobileColors.foreground, fontSize: 25, fontWeight: '700' },
    card: {
      backgroundColor: mobileColors.white,
      borderColor: mobileColors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 20,
      padding: 18,
      gap: 8
    },
    name: { color: mobileColors.foreground, fontSize: 18, fontWeight: '700' },
    identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    identityCopy: { flex: 1, minWidth: 0, gap: 4 },
    statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    sectionTitle: { color: mobileColors.foreground, fontSize: 16, fontWeight: '700', marginBottom: 4 },
    label: { color: mobileColors.muted, fontSize: 12, marginTop: 6 },
    value: { color: mobileColors.foreground, fontSize: 14, lineHeight: 20 },
    muted: { color: mobileColors.muted, fontSize: 13, lineHeight: 19 },
    error: { color: mobileColors.danger, fontSize: 13 },
    linkRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 56 },
    linkRowText: { color: mobileColors.foreground, flex: 1, fontSize: 15, fontWeight: '700' }
  })
