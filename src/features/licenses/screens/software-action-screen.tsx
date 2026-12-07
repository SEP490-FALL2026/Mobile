import { useNavigation, usePreventRemove } from '@react-navigation/native'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, Platform, Switch, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { apiErrorInfo } from '@/shared/api/api-error'
import { mayCreateRequest } from '@/shared/api/request-eligibility'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { isUuid } from '@/shared/lib/is-uuid'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import {
  DepartmentSoftwareUnavailable,
  listsSoftwarePlan,
  requiresDepartmentSoftware,
  useDepartmentSoftware
} from '@/shared/api/department-software'
import { BackButton } from '@/shared/ui/back-button'
import { ConfirmationDialog } from '@/shared/ui/confirmation-dialog'
import { KeyboardAwareScrollView } from '@/shared/ui/keyboard-aware-scroll-view'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { useRenewalOpening, useSoftwareAction, useSoftwareReturns } from '../hooks/use-software-actions'
import { useSoftwareDetail } from '../hooks/use-software-detail'
import { renewalTerm, softwareActions } from '../model/software-actions'
import { softwareActionStyles } from './software-action-styles'

const termErrors = {
  'ACCESS_REQUEST.TERM_REQUIRED': 'TERM_REQUIRED',
  'ACCESS_REQUEST.TERM_MONTHS_OUT_OF_RANGE': 'TERM_MONTHS_OUT_OF_RANGE',
  'ACCESS_REQUEST.TERM_NOT_ASKED': 'TERM_NOT_ASKED',
  'ACCESS_REQUEST.TERM_LONG_TERM_NOT_ALLOWED': 'TERM_LONG_TERM_NOT_ALLOWED',
  'ACCESS_REQUEST.TERM_CONTRACT_ENDED': 'TERM_CONTRACT_ENDED',
  'ACCESS_REQUEST.K1_ANNUAL_TERM_FIXED': 'K1_ANNUAL_TERM_FIXED',
  'ACCESS_REQUEST.K1_ANNUAL_CONTRACT_TOO_SHORT': 'K1_ANNUAL_CONTRACT_TOO_SHORT'
} as const

export function SoftwareActionScreen({
  assignmentId,
  action,
  fromRequestId
}: {
  assignmentId: string
  action: 'renew' | 'return'
  fromRequestId?: string
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = softwareActionStyles(colors)
  const router = useRouter()
  const navigation = useNavigation()
  const session = useSession()
  const profile = useAccountProfile()
  const detail = useSoftwareDetail(assignmentId)
  const returns = useSoftwareReturns(assignmentId, action === 'return' && !!detail.data)
  const renewalOpening = useRenewalOpening(assignmentId)
  const submit = useSoftwareAction(assignmentId)
  const [reason, setReason] = useState('')
  const [months, setMonths] = useState('')
  const [longTerm, setLongTerm] = useState(false)
  const [annualTerm, setAnnualTerm] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [validation, setValidation] = useState(false)
  const sending = useRef(false)
  const allowRemoval = useRef(false)
  const inFlight = submit.isPending || sending.current
  const departmentOnly = action === 'renew' && requiresDepartmentSoftware(profile.data?.roles[0])
  const department = useDepartmentSoftware(
    departmentOnly && !profile.isError && mayCreateRequest(profile.data) && !detail.isError && !!detail.data,
    profile.data?.employee.department?.code
  )

  usePreventRemove(inFlight, ({ data }) => {
    if (allowRemoval.current) navigation.dispatch(data.action)
  })
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => inFlight || sending.current)
      return () => subscription.remove()
    }, [inFlight])
  )

  if (session.state === 'anonymous') return <Redirect href='/' />
  const right = detail.isError ? undefined : detail.data
  const planListed =
    !!right && department.isSuccess && listsSoftwarePlan(department.data, right.application.id, right.plan.id)
  const type = right?.provisioningType
  const term = type && renewalTerm(type, months, longTerm, annualTerm)
  const renewing = action === 'renew'
  const reasonLabel = t(renewing ? 'requests.createLive.reason' : 'licenses.live.actions.returnReason')
  const termLabel = t(type === 'K1' ? 'requests.createLive.termRequired' : 'licenses.live.actions.duration')
  const loading =
    session.state === 'loading' ||
    profile.isLoading ||
    detail.isLoading ||
    department.isLoading ||
    (action === 'return' && returns.isLoading)
  const activeReturn = returns.data?.state === 'AWAITING_REVOCATION' ? returns.data : undefined
  const available =
    right &&
    !profile.isError &&
    mayCreateRequest(profile.data) &&
    softwareActions(right)[action] &&
    (renewing ? !renewalOpening && (!departmentOnly || planListed) : !returns.isError && !activeReturn)
  const error = apiErrorInfo(submit.error)
  const code = error.code ?? ''
  const fields = typeof error.details === 'object' && error.details !== null ? error.details : {}
  const opensOn =
    'opensOn' in fields && typeof fields.opensOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fields.opensOn)
      ? fields.opensOn
      : undefined
  const opensDate = opensOn ? new Date(`${opensOn}T00:00:00Z`) : undefined
  const termRefusal =
    error.status === 422 && Object.hasOwn(termErrors, code) ? termErrors[code as keyof typeof termErrors] : undefined
  const conflictId = 'requestId' in fields && isUuid(fields.requestId) ? fields.requestId : undefined
  const existing = code === 'ACCESS_REQUEST.ALREADY_HOLDS_ACCESS' && 'assignment' in fields ? fields.assignment : null
  const existingAssignment =
    typeof existing === 'object' && existing !== null && 'assignmentId' in existing && isUuid(existing.assignmentId)
      ? existing.assignmentId
      : undefined
  const renewalConflict =
    error.status === 409 &&
    [
      'RENEWAL_REQUEST.ALREADY_REQUESTED',
      'RENEWAL_REQUEST.SWITCH_PENDING',
      'RETURN_REQUEST.RENEWAL_PENDING',
      'ACCESS_REQUEST.OPEN_REQUEST_EXISTS'
    ].includes(code)
  const returnConflict = error.status === 409 && code === 'RETURN_REQUEST.ALREADY_REQUESTED'
  const conflict = activeReturn?.id ?? (renewalConflict || returnConflict ? conflictId : undefined)
  const originChanged = error.status === 422 && code === 'RETURN_REQUEST.ORIGIN_MISMATCH'
  const retryableError =
    !!termRefusal && termRefusal !== 'TERM_CONTRACT_ENDED' && termRefusal !== 'K1_ANNUAL_CONTRACT_TOO_SHORT'
  const editable = !!available && !loading && !inFlight && !submit.isSuccess && (!submit.isError || retryableError)
  const ready = editable && (!renewing || !!term) && reason.trim().length > 0
  let message = t('requests.createLive.submitUncertain')
  if (submit.error instanceof DepartmentSoftwareUnavailable) message = t('requests.createLive.catalog.notListed')
  else if (termRefusal) message = t(`requests.createLive.termRefusals.${termRefusal}`)
  else if (code === 'RENEWAL_REQUEST.WINDOW_NOT_OPEN')
    message =
      opensDate && Number.isFinite(opensDate.getTime())
        ? t('licenses.live.actions.openOn', {
            date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(opensDate)
          })
        : t('licenses.live.actions.renewLater')
  else if (code === 'EMPLOYEE.NOT_STARTED') message = t('requests.createLive.notStarted')
  else if (code === 'FINANCE.SETUP_INCOMPLETE') message = t('requests.createLive.previewNoCostCenter')
  else if (code === 'RETURN_REQUEST.NO_DEPARTMENT' || code === 'ACCESS_REQUEST.NO_DEPARTMENT')
    message = t('licenses.live.actions.contactAdmin')
  else if (code === 'ACCESS_REQUEST.OPEN_LIMIT_REACHED') message = t('requests.createLive.submitRejected.limit')
  else if (code === 'ACCESS_REQUEST.ALREADY_HOLDS_ACCESS')
    message = t('requests.createLive.submitRejected.existingAccess')
  else if (code === 'ACCESS_REQUEST.OPEN_REQUEST_EXISTS') message = t('requests.createLive.submitRejected.openRequest')
  else if (
    code === 'RETURN_REQUEST.ASSIGNMENT_NOT_RETURNABLE' &&
    'reason' in fields &&
    fields.reason === 'GRANT_NOT_COMPLETED'
  )
    message = t('licenses.live.actions.withdrawFirst')
  else if (originChanged) message = t('licenses.live.actions.originChanged')
  else if (error.status && [403, 404, 409, 422].includes(error.status) && code)
    message = t('licenses.live.actions.unavailable')

  function send() {
    if (!ready || sending.current || (action === 'return' && !confirming)) return
    if (action === 'renew' && !term) return
    sending.current = true
    submit.mutate(
      action === 'renew' && term
        ? {
            action: 'renew',
            reason: reason.trim(),
            term,
            ...(departmentOnly && right
              ? { departmentPlan: { applicationId: right.application.id, planId: right.plan.id } }
              : {})
          }
        : { action: 'return', reason: reason.trim(), fromRequestId },
      {
        onSuccess: (id) => {
          sending.current = false
          allowRemoval.current = true
          setConfirming(false)
          if (renewing) router.replace({ pathname: '/live-requests/[requestId]', params: { requestId: id } })
          else router.replace({ pathname: '/return-requests/[returnRequestId]', params: { returnRequestId: id } })
        },
        onError: (failure) => {
          sending.current = false
          setConfirming(false)
          if (apiErrorInfo(failure).code === 'ACCESS_REQUEST.K1_ANNUAL_TERM_FIXED') setAnnualTerm(true)
        }
      }
    )
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <BackButton
          label={t('common.back')}
          disabled={inFlight}
          onPress={() => {
            if (!sending.current)
              goBackOr(router, { pathname: '/my-software/[softwareId]', params: { softwareId: assignmentId } })
          }}
        />
        <Text accessibilityRole='header' style={styles.title}>
          {t(`licenses.live.actions.${action}`)}
        </Text>
        {loading ? (
          <Text accessibilityRole='progressbar' style={styles.text}>
            {t('licenses.live.loading')}
          </Text>
        ) : null}
        {detail.isError ||
        profile.isError ||
        (departmentOnly && department.isError) ||
        (action === 'return' && returns.isError) ? (
          <>
            <ApiErrorNotice
              error={detail.error ?? profile.error ?? department.error ?? returns.error}
              fallback={t('licenses.live.error')}
              style={styles.error}
            />
            <PressableFeedback
              accessibilityRole='button'
              onPress={() => {
                void detail.refetch()
                void profile.refetch()
                if (action === 'return') void returns.refetch()
                if (departmentOnly && department.isError) void department.refetch()
              }}
              style={styles.link}
            >
              <Text style={styles.linkText}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : null}
        {right ? (
          <View style={styles.card}>
            <Text style={styles.heading}>{right.application.name}</Text>
            <Text style={styles.text}>{t('licenses.live.plan', { plan: right.plan.name })}</Text>
          </View>
        ) : null}
        {!loading && !available && !submit.isError && !conflict ? (
          <Text accessibilityRole='alert' style={styles.error}>
            {departmentOnly && department.isSuccess && !planListed
              ? t('requests.createLive.catalog.notListed')
              : renewing && renewalOpening
                ? t('licenses.live.actions.openOn', {
                    date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                      renewalOpening
                    )
                  })
                : t('licenses.live.actions.unavailable')}
          </Text>
        ) : null}
        {submit.isError ? <ApiErrorNotice error={submit.error} fallback={message} style={styles.error} /> : null}
        {conflict ? (
          <PressableFeedback
            accessibilityRole='button'
            style={styles.link}
            onPress={() => {
              if (returnConflict || activeReturn)
                router.replace({
                  pathname: '/return-requests/[returnRequestId]',
                  params: { returnRequestId: conflict }
                })
              else router.replace({ pathname: '/live-requests/[requestId]', params: { requestId: conflict } })
            }}
          >
            <Text style={styles.linkText}>
              {t(
                returnConflict || activeReturn
                  ? 'licenses.live.actions.returnStatus'
                  : 'requests.createLive.reviewDetails.openRequest'
              )}
            </Text>
          </PressableFeedback>
        ) : null}
        {originChanged ? (
          <PressableFeedback
            accessibilityRole='button'
            style={styles.link}
            onPress={() =>
              router.replace({ pathname: '/my-software/[softwareId]', params: { softwareId: assignmentId } })
            }
          >
            <Text style={styles.linkText}>{t('requests.createLive.reviewDetails.openAccess')}</Text>
          </PressableFeedback>
        ) : null}
        {existingAssignment ? (
          <PressableFeedback
            accessibilityRole='button'
            style={styles.link}
            onPress={() =>
              router.replace({
                pathname: '/my-software/[softwareId]',
                params: { softwareId: existingAssignment }
              })
            }
          >
            <Text style={styles.linkText}>{t('requests.createLive.reviewDetails.openAccess')}</Text>
          </PressableFeedback>
        ) : null}
        {available && !loading && (!submit.isError || retryableError) ? (
          <>
            {renewing && (type === 'K2' || type === 'K5') ? (
              <View style={styles.switch}>
                <Text style={styles.text}>{t('licenses.live.actions.longTerm')}</Text>
                <Switch
                  accessibilityLabel={t('licenses.live.actions.longTerm')}
                  value={longTerm}
                  disabled={!editable}
                  onValueChange={setLongTerm}
                />
              </View>
            ) : null}
            {renewing && annualTerm ? (
              <Text style={styles.text}>{t('requests.createLive.termRefusals.K1_ANNUAL_TERM_FIXED')}</Text>
            ) : null}
            {renewing && !annualTerm && !longTerm ? (
              <>
                <Text style={styles.text}>{termLabel}</Text>
                <TextInput
                  accessibilityLabel={termLabel}
                  value={months}
                  editable={editable}
                  keyboardType='number-pad'
                  maxLength={2}
                  onChangeText={setMonths}
                  style={styles.input}
                />
              </>
            ) : null}
            <Text style={styles.text}>{reasonLabel}</Text>
            <TextInput
              accessibilityLabel={reasonLabel}
              value={reason}
              editable={editable}
              multiline
              maxLength={1000}
              onChangeText={setReason}
              style={[styles.input, styles.reason]}
            />
            {validation && !ready ? (
              <Text style={styles.error} accessibilityRole='alert'>
                {t('requests.createLive.validation')}
              </Text>
            ) : null}
            <PressableFeedback
              accessibilityRole='button'
              disabled={!editable}
              accessibilityState={{ disabled: !editable, busy: inFlight }}
              style={[styles.button, !editable && styles.disabled]}
              onPress={() => {
                if (!ready) {
                  setValidation(true)
                  return
                }
                if (renewing) send()
                else setConfirming(true)
              }}
            >
              <Text style={styles.buttonText}>
                {t(renewing ? 'requests.createLive.submit' : 'licenses.live.actions.return')}
              </Text>
            </PressableFeedback>
          </>
        ) : null}
      </KeyboardAwareScrollView>
      <ConfirmationDialog
        visible={confirming}
        title={t('licenses.live.actions.returnConfirm')}
        message={t('licenses.live.actions.returnWarning')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('licenses.live.actions.returnConfirm')}
        destructive
        busy={inFlight}
        disabled={!ready}
        onCancel={() => setConfirming(false)}
        onConfirm={send}
      />
    </SafeAreaView>
  )
}
