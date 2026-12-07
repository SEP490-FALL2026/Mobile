import { type NavigationAction, useNavigation, usePreventRemove } from '@react-navigation/native'
import { type Href, Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { SoftwareIcon } from '@/entities/software'
import { BackButton } from '@/shared/ui/back-button'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import type { RequestablePlanPageResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/requestable-software'
import { DepartmentSoftwareUnavailable, requiresDepartmentSoftware } from '@/shared/api/department-software'
import { mayCreateRequest } from '@/shared/api/request-eligibility'
import { useSession } from '@/shared/api/session-context'
import { apiErrorMessage } from '@/shared/api/api-message'
import { apiErrorInfo } from '@/shared/api/api-error'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { ErrorReference } from '@/shared/ui/error-reference'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { goBackOr } from '@/shared/lib/go-back-or'
import { isUuid } from '@/shared/lib/is-uuid'
import { KeyboardAwareScrollView } from '@/shared/ui/keyboard-aware-scroll-view'

import { RequestCatalog } from '../components/request-catalog'
import { RequestPreview } from '../components/request-preview'
import { RequestPlanSwitch, type SwitchSource } from '../components/request-plan-switch'
import { useLiveRequestCreate } from '../hooks/use-live-request-create'
import { useRefreshRequestCatalog, useRequestAgainPlan } from '../hooks/use-request-catalog'

const ANNUAL_TERM_MONTHS = 12

function switchRejection(error: unknown) {
  const { code, details, status } = apiErrorInfo(error)
  const fields = typeof details === 'object' && details !== null ? details : {}
  const requestId = 'requestId' in fields && isUuid(fields.requestId) ? fields.requestId : undefined
  if (status === 409 && code === 'ACCESS_REQUEST.HOLDS_OTHER_PLAN') {
    const held: unknown[] = 'held' in fields && Array.isArray(fields.held) ? fields.held : []
    const plans = held.flatMap((plan): SwitchSource[] => {
      if (
        typeof plan !== 'object' ||
        plan === null ||
        !('assignmentId' in plan) ||
        !isUuid(plan.assignmentId) ||
        !('planName' in plan) ||
        typeof plan.planName !== 'string' ||
        !('revocationUnderWay' in plan) ||
        typeof plan.revocationUnderWay !== 'boolean'
      )
        return []
      const price = 'monthlyPrice' in plan ? plan.monthlyPrice : null
      const monthlyPrice =
        typeof price === 'object' &&
        price !== null &&
        'amount' in price &&
        'currency' in price &&
        typeof price.amount === 'string' &&
        typeof price.currency === 'string'
          ? { amount: price.amount, currency: price.currency }
          : null
      return [
        {
          assignmentId: plan.assignmentId,
          planName: plan.planName,
          monthlyPrice,
          paidThroughOn: 'paidThroughOn' in plan && typeof plan.paidThroughOn === 'string' ? plan.paidThroughOn : null,
          revocationUnderWay: plan.revocationUnderWay
        }
      ]
    })
    return { kind: 'HOLDS_OTHER_PLAN', plans } as const
  }
  if (status === 409 && code === 'ACCESS_REQUEST.OTHER_PLAN_REQUEST_OPEN')
    return { kind: 'OTHER_PLAN_REQUEST_OPEN', requestId } as const
  if (status === 409 && code === 'ACCESS_REQUEST.SWITCH_SOURCE_BUSY')
    return { kind: 'SWITCH_SOURCE_BUSY', requestId } as const
  if (status === 422 && code === 'ACCESS_REQUEST.SWITCH_SOURCE_INVALID')
    return { kind: 'SWITCH_SOURCE_INVALID' } as const
  return undefined
}

function previewErrorKey(error: unknown) {
  if (typeof error !== 'object' || error === null || !('info' in error)) return 'previewError'
  const info = error.info
  if (typeof info !== 'object' || info === null || !('error' in info)) return 'previewError'
  const detail = info.error
  if (typeof detail !== 'object' || detail === null || !('code' in detail)) return 'previewError'
  switch (detail.code) {
    case 'EMPLOYEE.NOT_STARTED':
      return 'notStarted'
    case 'ACCESS_REQUEST.PLAN_BOUND_TO_DEVICE':
      return 'deviceBound'
    case 'FINANCE.SETUP_INCOMPLETE':
      return 'previewNoCostCenter'
    case 'ACCESS_REQUEST.NO_DEPARTMENT':
    case 'REQUEST_PARTY.INELIGIBLE':
      return 'previewNoDepartment'
    case 'ACCESS_REQUEST.PLAN_NOT_FOUND':
    case 'ACCESS_REQUEST.APPLICATION_RETIRED':
      return 'previewPlanUnavailable'
    case 'AUTHENTICATION_REQUIRED':
    case 'INVALID_ACCESS_TOKEN':
      return 'previewAuthentication'
    case 'VALIDATION_ERROR':
      return 'previewInvalid'
    default:
      return 'previewError'
  }
}

function submitRejection(error: unknown) {
  if (typeof error !== 'object' || error === null || !('status' in error) || !('info' in error)) return undefined
  const info = error.info
  if (typeof info !== 'object' || info === null || !('error' in info)) return undefined
  const detail = info.error
  if (typeof detail !== 'object' || detail === null || !('code' in detail)) return undefined
  if (error.status === 409) {
    switch (detail.code) {
      case 'EMPLOYEE.NOT_STARTED':
        return 'notStarted'
      case 'ACCESS_REQUEST.ALREADY_HOLDS_ACCESS':
        return 'existingAccess'
      case 'ACCESS_REQUEST.OPEN_REQUEST_EXISTS':
        return 'openRequest'
      case 'FINANCE.SETUP_INCOMPLETE':
        return 'costCenter'
      case 'ACCESS_REQUEST.APPLICATION_RETIRED':
      case 'ACCESS_REQUEST.NO_DEPARTMENT':
        return detail.code === 'ACCESS_REQUEST.NO_DEPARTMENT' ? 'department' : 'plan'
    }
  }
  if (error.status === 404 && detail.code === 'ACCESS_REQUEST.PLAN_NOT_FOUND') return 'plan'
  if (error.status === 403 && detail.code === 'ACCESS_REQUEST.SUPER_ADMIN_CANNOT_REQUEST') return 'ineligible'
  if (error.status === 422) {
    switch (detail.code) {
      case 'ACCESS_REQUEST.PLAN_BOUND_TO_DEVICE':
        return 'deviceBound'
      case 'ACCESS_REQUEST.K1_ANNUAL_TERM_FIXED':
        return 'annualFixed'
      case 'ACCESS_REQUEST.K1_ANNUAL_CONTRACT_TOO_SHORT':
        return 'annualTooShort'
      case 'ACCESS_REQUEST.OPEN_LIMIT_REACHED':
        return 'limit'
      case 'REQUEST_PARTY.INELIGIBLE':
        return 'ineligible'
      case 'ACCESS_REQUEST.TERM_REQUIRED':
      case 'ACCESS_REQUEST.TERM_MONTHS_OUT_OF_RANGE':
      case 'ACCESS_REQUEST.TERM_NOT_ASKED':
      case 'ACCESS_REQUEST.TERM_LONG_TERM_NOT_ALLOWED':
      case 'ACCESS_REQUEST.TERM_CONTRACT_ENDED':
        return 'term'
      case 'VALIDATION_ERROR':
        return 'invalid'
    }
  }
  return undefined
}

function submitConflictId(error: unknown, rejection: string | undefined) {
  if (rejection !== 'openRequest' && rejection !== 'existingAccess') return undefined
  if (typeof error !== 'object' || error === null || !('info' in error)) return undefined
  const info = error.info
  if (typeof info !== 'object' || info === null || !('error' in info)) return undefined
  const detail = info.error
  if (typeof detail !== 'object' || detail === null || !('details' in detail)) return undefined
  const fields = detail.details
  if (typeof fields !== 'object' || fields === null) return undefined
  let id: unknown
  if (rejection === 'openRequest' && 'requestId' in fields) id = fields.requestId
  if (rejection === 'existingAccess' && 'assignment' in fields) {
    const assignment = fields.assignment
    if (typeof assignment === 'object' && assignment !== null && 'assignmentId' in assignment)
      id = assignment.assignmentId
  }
  return typeof id === 'string' && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)
    ? id
    : undefined
}

type Application = { id: string; name: string }

export function LiveRequestCreateScreen({
  initialApplication,
  initialPlanId
}: {
  initialApplication?: Application
  initialPlanId?: string
}) {
  return initialApplication && initialPlanId ? (
    <RequestAgain application={initialApplication} planId={initialPlanId} />
  ) : (
    <LiveRequestForm initialApplication={initialApplication} />
  )
}

function RequestAgain({ application, planId }: { application: Application; planId: string }) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  const router = useRouter()
  const profile = useAccountProfile()
  const session = useSession()
  const departmentOnly = requiresDepartmentSoftware(profile.data?.roles[0])
  const plan = useRequestAgainPlan(
    application.id,
    planId,
    !profile.isError && mayCreateRequest(profile.data),
    departmentOnly
  )
  if (session.state === 'loading' || (session.state === 'authenticated' && (profile.isLoading || plan.isLoading))) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.content}>
          <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/live-requests')} />
          <Text accessibilityRole='progressbar' style={styles.muted}>
            {t('requests.createLive.loading')}
          </Text>
        </View>
      </SafeAreaView>
    )
  }
  return (
    <LiveRequestForm
      initialApplication={departmentOnly && !plan.data?.applicationListed ? undefined : application}
      initialPlan={plan.isError ? undefined : (plan.data?.plan ?? undefined)}
    />
  )
}

function LiveRequestForm({
  initialApplication,
  initialPlan
}: {
  initialApplication?: Application
  initialPlan?: RequestablePlanPageResponseDtoDataItemsItem
}) {
  const { colors: mobileColors } = useMobileTheme()
  const styles = createStyles(mobileColors)
  const { t } = useTranslation()
  const router = useRouter()
  const navigation = useNavigation()
  const session = useSession()
  const profile = useAccountProfile()
  const [hasSearch, setHasSearch] = useState(false)
  const [selected, setSelected] = useState(initialPlan)
  const [term, setTerm] = useState('')
  const [annualTerm, setAnnualTerm] = useState(false)
  const [switchChoice, setSwitchChoice] = useState<string>()
  const [notStarted, setNotStarted] = useState(false)
  const [reason, setReason] = useState('')
  const [validation, setValidation] = useState(false)
  const [destination, setDestination] = useState<Href | 'back'>()
  const [pendingAction, setPendingAction] = useState<NavigationAction>()
  const [exitApp, setExitApp] = useState(false)
  const [choosing, setChoosing] = useState(!initialPlan)
  const [application, setApplication] = useState(initialApplication)
  const stepBackRef = useRef<() => boolean>(() => false)
  const sent = useRef(false)
  const allowRemoval = useRef(false)
  const scroll = useRef<ScrollView>(null)
  const scrollY = useRef(0)
  const permitted = !profile.isError && mayCreateRequest(profile.data)
  const departmentOnly = requiresDepartmentSoftware(profile.data?.roles[0])
  const { preview, submit } = useLiveRequestCreate(departmentOnly)
  const refreshCatalog = useRefreshRequestCatalog()
  const dirty = !!selected || hasSearch || !!reason || !!term
  const inFlight = submit.isPending || (sent.current && !submit.isError && !submit.isSuccess)
  usePreventRemove(session.state === 'authenticated' && (dirty || inFlight), ({ data }) => {
    if (allowRemoval.current) navigation.dispatch(data.action)
    else if (!inFlight && !(sent.current && !submit.isError && !submit.isSuccess)) setPendingAction(data.action)
  })
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (session.state !== 'authenticated') return false
        if (inFlight || (sent.current && !submit.isError && !submit.isSuccess)) return true
        if (stepBackRef.current()) return true
        if (router.canGoBack() || !dirty) return false
        setExitApp(true)
        return true
      })
      return () => subscription.remove()
    }, [dirty, inFlight, router, session.state, submit.isError, submit.isSuccess])
  )
  const type = selected?.provisioningType
  const asksTerm = type === 'K1' || type === 'K2' || type === 'K5'
  const termMonths = annualTerm ? ANNUAL_TERM_MONTHS : term ? Number(term) : undefined
  const validTerm =
    type === 'K4' ||
    annualTerm ||
    (asksTerm &&
      ((!term && type !== 'K1') ||
        (termMonths !== undefined &&
          /^\d+$/.test(term) &&
          Number.isSafeInteger(termMonths) &&
          termMonths >= 1 &&
          termMonths <= 12)))
  const valid = validTerm && reason.trim().length > 0 && reason.trim().length <= 1000
  const currentPreview =
    preview.data &&
    selected &&
    preview.data.input.planId === selected.id &&
    (preview.data.input.termMonths ?? undefined) === termMonths &&
    preview.data.reason === reason.trim()
      ? preview.data.preview
      : undefined
  const locked = inFlight || submit.isError || submit.isSuccess
  const switchFailure = submit.isError ? switchRejection(submit.error) : undefined
  const switchPlans =
    switchFailure?.kind === 'HOLDS_OTHER_PLAN' ? switchFailure.plans : (currentPreview?.otherPlansHeld ?? [])
  const checkedSource = switchFailure ? undefined : preview.data?.input.switchFromAssignmentId
  const selectedSource =
    switchPlans.find((plan) => plan.assignmentId === switchChoice) ??
    (switchPlans.length === 1 ? switchPlans[0] : undefined)
  const previewIssue = notStarted ? 'notStarted' : preview.isError ? previewErrorKey(preview.error) : undefined
  const removedFromDepartment =
    preview.error instanceof DepartmentSoftwareUnavailable || submit.error instanceof DepartmentSoftwareUnavailable
  const reviewBlocked = removedFromDepartment || previewIssue === 'notStarted' || previewIssue === 'deviceBound'
  // The flow has steps (catalog -> plans -> details -> review). One back button walks them backwards; only the
  // first step leaves the screen. Returns false when there is no earlier step.
  const stepBack = useCallback(() => {
    if (locked) return false
    if (selected && !choosing && currentPreview) {
      preview.reset()
      setSwitchChoice(undefined)
      return true
    }
    if (selected && !choosing) {
      setChoosing(true)
      return true
    }
    if (application) {
      setApplication(undefined)
      return true
    }
    return false
  }, [application, choosing, currentPreview, locked, preview, selected])
  useEffect(() => {
    stepBackRef.current = stepBack
  }, [stepBack])
  const canSend =
    !!currentPreview?.canSubmit &&
    !currentPreview.termRefusal &&
    !currentPreview.existingAccess &&
    !currentPreview.blockedBy &&
    !currentPreview.limits.refusal &&
    (switchPlans.length === 0
      ? !checkedSource
      : !!selectedSource && !selectedSource.revocationUnderWay && selectedSource.assignmentId === checkedSource)

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (!permitted) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.content}>
          {profile.isError ? (
            <ApiErrorNotice error={profile.error} fallback={t('account.error')} style={styles.error} />
          ) : (
            <Text accessibilityRole={profile.data ? 'alert' : 'progressbar'} style={styles.error}>
              {profile.data ? t('requests.createLive.ineligible') : t('account.loading')}
            </Text>
          )}
          {profile.isError ? (
            <PressableFeedback accessibilityRole='button' onPress={() => void profile.refetch()} style={styles.action}>
              <Text style={styles.actionText}>{t('account.retry')}</Text>
            </PressableFeedback>
          ) : null}
          <PressableFeedback accessibilityRole='button' onPress={() => router.replace('/home')} style={styles.action}>
            <Text style={styles.actionText}>{t('navigation.home')}</Text>
          </PressableFeedback>
        </View>
      </SafeAreaView>
    )
  }
  const rejection = submit.isError ? submitRejection(submit.error) : undefined
  const submissionErrorMessage = apiErrorMessage(
    submit.error,
    removedFromDepartment
      ? t('requests.createLive.catalog.notListed')
      : switchFailure
        ? t(`requests.planSwitch.${switchFailure.kind}`)
        : rejection === 'notStarted' || rejection === 'deviceBound'
          ? t(`requests.createLive.${rejection}`)
          : rejection
            ? t(`requests.createLive.submitRejected.${rejection}`)
            : t('requests.createLive.submitUncertain')
  )
  const conflictId = submit.isError ? submitConflictId(submit.error, rejection) : undefined
  const chooseAnotherPlan = removedFromDepartment || rejection === 'deviceBound' || rejection === 'annualTooShort'
  function resetSubmission() {
    sent.current = false
    submit.reset()
    preview.reset()
  }
  function openCatalog() {
    if (removedFromDepartment || previewIssue === 'deviceBound' || rejection === 'deviceBound') void refreshCatalog()
    resetSubmission()
    setSelected(undefined)
    setApplication(undefined)
    setTerm('')
    setAnnualTerm(false)
    setSwitchChoice(undefined)
    setChoosing(true)
    setValidation(false)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  function review(switchFromAssignmentId?: string) {
    if (reviewBlocked || preview.isPending) return
    if (!selected || !valid) {
      setValidation(true)
      return
    }
    setValidation(false)
    preview.mutate(
      {
        applicationId: selected.application.id,
        body: {
          planId: selected.id,
          ...(termMonths === undefined ? {} : { termMonths }),
          ...(switchFromAssignmentId ? { switchFromAssignmentId } : {})
        },
        reason: reason.trim()
      },
      {
        onSuccess: ({ preview: result }) => {
          if (type === 'K1' && result.termRefusal === 'K1_ANNUAL_TERM_FIXED') setAnnualTerm(true)
        },
        onError: (error) => {
          if (previewErrorKey(error) === 'notStarted') setNotStarted(true)
        }
      }
    )
  }
  function send() {
    if (!selected || !valid || !canSend || locked || sent.current) return
    sent.current = true
    submit.mutate(
      {
        applicationId: selected.application.id,
        body: {
          planId: selected.id,
          businessReason: reason.trim(),
          ...(checkedSource ? { switchFromAssignmentId: checkedSource } : {}),
          ...(termMonths === undefined ? {} : { termMonths })
        }
      },
      {
        onSuccess: (id) => {
          allowRemoval.current = true
          router.replace({ pathname: '/live-requests/[requestId]', params: { requestId: id } })
        }
      }
    )
  }
  function navigateTo(target: Href | 'back') {
    if (inFlight || (sent.current && !submit.isError && !submit.isSuccess)) return
    if (dirty) {
      setDestination(target)
      return
    }
    if (target === 'back') goBackOr(router, '/live-requests')
    else router.replace(target)
  }
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAwareScrollView
        ref={scroll}

        contentContainerStyle={styles.content}
        onScroll={(event) => {
          scrollY.current = event.nativeEvent.contentOffset.y
        }}
        scrollEventThrottle={32}
      >
        <BackButton
          disabled={inFlight}
          label={t('common.back')}
          onPress={() => {
            if (!stepBack()) navigateTo('back')
            scroll.current?.scrollTo({ y: 0, animated: false })
          }}
        />
        {(!selected || choosing) && !application ? (
          <>
            <Text accessibilityRole='header' style={styles.pageTitle}>
              {t('requests.createLive.title')}
            </Text>
            <Text style={styles.muted}>{t('requests.createLive.intro')}</Text>
          </>
        ) : null}
        {locked ? (
          <View>
            <Text accessibilityRole='alert' style={styles.error}>
              {submit.isError ? submissionErrorMessage : t('requests.createLive.sending')}
            </Text>
            {submit.isError ? <ErrorReference error={submit.error} /> : null}
            {switchFailure && 'requestId' in switchFailure && switchFailure.requestId ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() => {
                  if (switchFailure.requestId)
                    navigateTo({
                      pathname: '/live-requests/[requestId]',
                      params: { requestId: switchFailure.requestId }
                    })
                }}
              >
                <Text style={styles.actionText}>{t('requests.createLive.reviewDetails.openRequest')}</Text>
              </PressableFeedback>
            ) : null}
            {switchFailure?.kind === 'SWITCH_SOURCE_INVALID' ||
            (switchFailure?.kind === 'HOLDS_OTHER_PLAN' && switchPlans.length === 0) ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() => {
                  resetSubmission()
                  setSwitchChoice(undefined)
                  review()
                }}
              >
                <Text style={styles.actionText}>{t('requests.createLive.recheckRejected')}</Text>
              </PressableFeedback>
            ) : null}
            {conflictId && rejection === 'openRequest' ? (
              <PressableFeedback
                accessibilityRole='button'
                onPress={() =>
                  navigateTo({ pathname: '/live-requests/[requestId]', params: { requestId: conflictId } })
                }
                style={styles.action}
              >
                <Text style={styles.actionText}>{t('requests.createLive.reviewDetails.openRequest')}</Text>
              </PressableFeedback>
            ) : null}
            {conflictId && rejection === 'existingAccess' ? (
              <PressableFeedback
                accessibilityRole='button'
                onPress={() =>
                  navigateTo({ pathname: '/my-software/[softwareId]', params: { softwareId: conflictId } })
                }
                style={styles.action}
              >
                <Text style={styles.actionText}>{t('requests.createLive.reviewDetails.openAccess')}</Text>
              </PressableFeedback>
            ) : null}
            {chooseAnotherPlan ? (
              <PressableFeedback accessibilityRole='button' onPress={openCatalog} style={styles.action}>
                <Text style={styles.actionText}>
                  {t(
                    rejection === 'deviceBound'
                      ? 'requests.createLive.reloadCatalog'
                      : 'requests.createLive.openCatalog'
                  )}
                </Text>
              </PressableFeedback>
            ) : rejection && rejection !== 'notStarted' ? (
              <PressableFeedback
                accessibilityRole='button'
                onPress={() => {
                  if (rejection === 'annualFixed') setAnnualTerm(true)
                  resetSubmission()
                }}
                style={styles.action}
              >
                <Text style={styles.actionText}>{t('requests.createLive.recheckRejected')}</Text>
              </PressableFeedback>
            ) : null}
          </View>
        ) : null}
        {!selected || choosing ? (
          <>
            <RequestCatalog
              getScrollY={() => scrollY.current}
              scrollTo={(y, animated) => scroll.current?.scrollTo({ y, animated })}
              application={application}
              departmentOnly={departmentOnly}
              departmentCode={profile.data?.employee.department?.code}
              onApplicationChange={setApplication}
              onSearchChange={setHasSearch}
              onOpenAccess={(softwareId) =>
                navigateTo({ pathname: '/my-software/[softwareId]', params: { softwareId } })
              }
              onSelect={(plan) => {
                if (locked) return
                setHasSearch(false)
                setSelected(plan)
                setTerm('')
                setAnnualTerm(false)
                setSwitchChoice(undefined)
                setChoosing(false)
                scroll.current?.scrollTo({ y: 0, animated: true })
                preview.reset()
              }}
            />
          </>
        ) : null}
        {selected && !choosing ? (
          <View style={styles.card}>
            {!currentPreview ? (
              <>
                <Text accessibilityRole='header' style={styles.sectionTitle}>
                  {t('requests.createLive.selectedHeading')}
                </Text>
                <View style={styles.planRow}>
                  <SoftwareIcon name={selected.application.name} logoUrl={selected.application.logoUrl} />
                  <View style={styles.headerCopy}>
                    <Text style={styles.name}>{selected.application.name}</Text>
                    <Text style={styles.muted}>{t('licenses.live.plan', { plan: selected.name })}</Text>
                  </View>
                </View>
                {!selected.canSubmit ? <Text style={styles.error}>{t('requests.createLive.planBlocked')}</Text> : null}
                <View style={styles.divider} />
                {annualTerm ? (
                  <Text accessibilityRole='alert' style={styles.label}>
                    {t('requests.createLive.termRefusals.K1_ANNUAL_TERM_FIXED')}
                  </Text>
                ) : asksTerm ? (
                  <>
                    <Text style={styles.label}>
                      {t(type === 'K1' ? 'requests.createLive.termRequired' : 'requests.createLive.termOptional')}
                    </Text>
                    <TextInput
                      accessibilityLabel={t(
                        type === 'K1' ? 'requests.createLive.termRequired' : 'requests.createLive.termOptional'
                      )}
                      keyboardType='number-pad'
                      value={term}
                      maxLength={2}
                      editable={!locked && !reviewBlocked}
                      onChangeText={(value) => {
                        setTerm(value)
                        preview.reset()
                      }}
                      style={styles.input}
                    />
                  </>
                ) : type !== 'K4' ? (
                  <Text accessibilityRole='alert' style={styles.error}>
                    {t('requests.createLive.unsupportedType')}
                  </Text>
                ) : null}
                <Text style={styles.label}>{t('requests.createLive.reason')}</Text>
                <TextInput
                  accessibilityLabel={t('requests.createLive.reason')}
                  multiline
                  value={reason}
                  maxLength={1000}
                  editable={!locked && !reviewBlocked}
                  onChangeText={(value) => {
                    setReason(value)
                    preview.reset()
                  }}
                  style={[styles.input, styles.reason]}
                />
                {validation ? (
                  <Text accessibilityRole='alert' style={styles.error}>
                    {t('requests.createLive.validation')}
                  </Text>
                ) : null}
                <PressableFeedback
                  accessibilityRole='button'
                  accessibilityState={{ disabled: locked || reviewBlocked || preview.isPending }}
                  disabled={locked || reviewBlocked || preview.isPending}
                  onPress={() => review()}
                  style={styles.primary}
                >
                  <Text style={styles.primaryText}>{t('requests.createLive.preview')}</Text>
                </PressableFeedback>
                {preview.isPending ? (
                  <Text accessibilityRole='progressbar' style={styles.muted}>
                    {t('requests.createLive.previewLoading')}
                  </Text>
                ) : null}
                {previewIssue || removedFromDepartment ? (
                  <ApiErrorNotice
                    error={preview.error}
                    fallback={t(
                      removedFromDepartment
                        ? 'requests.createLive.catalog.notListed'
                        : `requests.createLive.${previewIssue}`
                    )}
                    style={styles.error}
                  />
                ) : null}
                {previewIssue === 'deviceBound' || removedFromDepartment ? (
                  <PressableFeedback accessibilityRole='button' onPress={openCatalog} style={styles.action}>
                    <Text style={styles.actionText}>{t('requests.createLive.reloadCatalog')}</Text>
                  </PressableFeedback>
                ) : null}
              </>
            ) : null}
            {currentPreview ? (
              <View style={styles.review}>
                <RequestPreview
                  preview={currentPreview}
                  reason={reason.trim()}
                  isOneTime={type === 'K4'}
                  onOpenAccess={(id) =>
                    navigateTo({ pathname: '/my-software/[softwareId]', params: { softwareId: id } })
                  }
                  onOpenRequest={(id) =>
                    navigateTo({ pathname: '/live-requests/[requestId]', params: { requestId: id } })
                  }
                />
                {switchPlans.length > 0 && currentPreview.limits.refusal !== 'OTHER_PLAN_REQUEST_OPEN' ? (
                  <RequestPlanSwitch
                    plans={switchPlans}
                    selectedId={selectedSource?.assignmentId}
                    checkedId={checkedSource}
                    disabled={inFlight || (locked && switchFailure?.kind !== 'HOLDS_OTHER_PLAN') || preview.isPending}
                    onSelect={setSwitchChoice}
                    onReview={(id) => {
                      if (switchFailure?.kind === 'HOLDS_OTHER_PLAN') resetSubmission()
                      setSwitchChoice(id)
                      review(id)
                    }}
                  />
                ) : null}
                <Text style={styles.muted}>
                  {canSend ? t('requests.createLive.canSubmit') : t('requests.createLive.cannotSubmit')}
                </Text>
                {currentPreview.blockedBy ? (
                  <Text style={styles.error}>
                    {currentPreview.blockedBy.reason === 'SPENDING_APPROVER'
                      ? t('requests.createLive.reviewDetails.blockedSpending')
                      : currentPreview.blockedBy.reason === 'UNPLACED'
                        ? t('requests.createLive.reviewDetails.blockedUnplaced')
                        : t('requests.createLive.blockedCode')}
                  </Text>
                ) : null}
                {currentPreview.existingAccess ? (
                  <Text style={styles.error}>{t('requests.createLive.existingAccess')}</Text>
                ) : null}
                {currentPreview.termRefusal ? (
                  <Text style={styles.error}>
                    {t(`requests.createLive.termRefusals.${currentPreview.termRefusal}`, {
                      defaultValue: t('requests.createLive.unknownTermRefusal')
                    })}
                  </Text>
                ) : null}
                {currentPreview.termRefusal === 'K1_ANNUAL_CONTRACT_TOO_SHORT' && !locked ? (
                  <PressableFeedback accessibilityRole='button' onPress={openCatalog} style={styles.action}>
                    <Text style={styles.actionText}>{t('requests.createLive.openCatalog')}</Text>
                  </PressableFeedback>
                ) : null}
                {currentPreview.limits.refusal === 'HAS_OPEN_REQUEST' ||
                currentPreview.limits.refusal === 'OPEN_LIMIT_REACHED' ? (
                  <Text style={styles.error}>{t(`requests.createLive.refusals.${currentPreview.limits.refusal}`)}</Text>
                ) : currentPreview.limits.refusal ? (
                  <Text style={styles.error}>{t(`requests.planSwitch.${currentPreview.limits.refusal}`)}</Text>
                ) : checkedSource && !currentPreview.canSubmit && switchPlans.length > 0 ? (
                  <Text style={styles.error}>{t('requests.planSwitch.unavailable')}</Text>
                ) : null}
                {currentPreview.spendSubmission === 'BLOCKED_UNTIL_PRICED' ? (
                  <Text style={styles.error}>{t('requests.createLive.pricingBlocked')}</Text>
                ) : null}
                <PressableFeedback
                  accessibilityRole='button'
                  accessibilityState={{ disabled: !canSend || locked }}
                  disabled={!canSend || locked}
                  onPress={send}
                  style={[styles.primary, (!canSend || locked) && styles.disabled]}
                >
                  <Text style={styles.primaryText}>{t('requests.createLive.submit')}</Text>
                </PressableFeedback>
              </View>
            ) : null}
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      <Modal
        transparent
        animationType='fade'
        visible={!!destination || !!pendingAction || exitApp}
        onRequestClose={() => {
          setDestination(undefined)
          setPendingAction(undefined)
          setExitApp(false)
        }}
      >
        <View style={styles.modalBackdrop}>
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text accessibilityRole='header' style={styles.name}>
              {t('requests.createLive.leaveTitle')}
            </Text>
            <Text style={styles.muted}>{t('requests.createLive.leaveMessage')}</Text>
            <PressableFeedback
              accessibilityRole='button'
              onPress={() => {
                setDestination(undefined)
                setPendingAction(undefined)
                setExitApp(false)
              }}
              style={styles.primary}
            >
              <Text style={styles.primaryText}>{t('requests.createLive.leaveCancel')}</Text>
            </PressableFeedback>
            <PressableFeedback
              accessibilityRole='button'
              onPress={() => {
                if (destination) {
                  allowRemoval.current = true
                  setDestination(undefined)
                  if (destination === 'back') goBackOr(router, '/live-requests')
                  else router.replace(destination)
                } else if (pendingAction) {
                  navigation.dispatch(pendingAction)
                  setPendingAction(undefined)
                } else if (exitApp) {
                  setExitApp(false)
                  BackHandler.exitApp()
                }
              }}
              style={styles.dialogAction}
            >
              <Text style={styles.actionText}>{t('requests.createLive.leaveConfirm')}</Text>
            </PressableFeedback>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    pageTitle: { color: mobileColors.foreground, fontSize: 26, fontWeight: '800', letterSpacing: -0.4 },
    safe: {
      flex: 1,
      backgroundColor: mobileColors.background,
      experimental_backgroundImage: mobileColors.backgroundGradient
    },
    content: { padding: 20, gap: 12, paddingBottom: 30 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 8,
      padding: 20,
      borderCurve: 'continuous',
      borderRadius: 22,
      backgroundColor: mobileColors.primarySoft
    },
    headerCopy: { flex: 1, minWidth: 0, gap: 4 },
    kicker: {
      color: mobileColors.primaryInk,
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 1,
      textTransform: 'uppercase'
    },
    sectionTitle: { color: mobileColors.foreground, fontSize: 16, fontWeight: '700' },
    headerIcon: {
      width: 48,
      height: 48,
      borderCurve: 'continuous',
      borderRadius: 16,
      backgroundColor: mobileColors.surface,
      alignItems: 'center',
      justifyContent: 'center'
    },
    planRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { color: mobileColors.foreground, fontSize: 25, fontWeight: '700' },
    headerSubtitle: { color: mobileColors.foreground, fontSize: 13, lineHeight: 19 },
    muted: { color: mobileColors.muted, fontSize: 13, lineHeight: 19 },
    label: { color: mobileColors.foreground, fontSize: 13, fontWeight: '700' },
    searchBox: {
      minHeight: 52,
      borderWidth: 1,
      borderColor: mobileColors.border,
      borderCurve: 'continuous',
      borderRadius: 16,
      backgroundColor: mobileColors.surface,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10
    },
    searchInput: { flex: 1, minWidth: 0, minHeight: 48, color: mobileColors.foreground },
    input: {
      backgroundColor: mobileColors.white,
      borderColor: mobileColors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 12,
      padding: 12,
      minHeight: 44,
      color: mobileColors.foreground
    },
    reason: { minHeight: 90, textAlignVertical: 'top' },
    card: {
      backgroundColor: mobileColors.white,
      borderColor: mobileColors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 20,
      padding: 18,
      gap: 10
    },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: mobileColors.border },
    selected: { borderColor: mobileColors.primary, borderWidth: 2 },
    name: { color: mobileColors.foreground, fontSize: 16, fontWeight: '700' },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    actionText: { color: mobileColors.primaryInk, fontWeight: '700' },
    primary: {
      backgroundColor: mobileColors.primary,
      borderCurve: 'continuous',
      borderRadius: 12,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12
    },
    primaryText: { color: mobileColors.onPrimary, fontWeight: '700' },
    disabled: { opacity: 0.4 },
    review: { gap: 9, borderTopColor: mobileColors.border, borderTopWidth: 1, paddingTop: 12 },
    error: { color: mobileColors.danger, fontSize: 13, lineHeight: 19 },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(36, 28, 24, 0.55)', justifyContent: 'center', padding: 24 },
    dialog: { backgroundColor: mobileColors.white, borderCurve: 'continuous', borderRadius: 20, padding: 22, gap: 14 },
    dialogAction: { minHeight: 48, alignItems: 'center', justifyContent: 'center' }
  })
