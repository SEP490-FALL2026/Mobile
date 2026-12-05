import { usePreventRemove } from '@react-navigation/native'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, Platform, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import type { SpendDecisionBodyDto } from '@/shared/api/generated/contracts'
import { readPolicyCrossCheck, type PolicyConfirmation } from '@/entities/access-request/policy-cross-check'
import { PolicyCrossCheckNotice } from '@/entities/access-request/policy-cross-check-notice'
import { useSession } from '@/shared/api/session-context'
import { apiSuccessMessage } from '@/shared/api/api-message'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { toggleChecklistYes, type ChecklistSelection } from '@/shared/lib/checklist-answers'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { BackButton } from '@/shared/ui/back-button'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import { KeyboardAwareScrollView } from '@/shared/ui/keyboard-aware-scroll-view'
import { ConfirmationDialog } from '@/shared/ui/confirmation-dialog'

import {
  ActionButton,
  DecisionForm,
  createSpendingStyles,
  getMutationErrorKey
} from '../components/spending-approval-parts'
import { useSpendApproval } from '../hooks/use-live-spending-approvals'
import { spendDecisionErrorCode, type SpendDecision } from '../model/live-spending-approvals'

type PendingDecision = { stepId: string; body: SpendDecisionBodyDto }

function isPolicyConflict(error: unknown) {
  const code = spendDecisionErrorCode(error)
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    error.status === 409 &&
    (code === 'POLICY.VERSION_CHANGED' || code === 'POLICY.NOT_IN_FORCE')
  )
}

// One individual decision uses policy 1.7. A cross-check rejection requires explicit confirmation.
export function SpendingDecisionScreen({ requestId }: { requestId: string }) {
  const { colors } = useMobileTheme()
  const styles = createSpendingStyles(colors)
  const { t } = useTranslation()
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const account = profile.data
  const isApprover = account?.roles.length === 1 && account.roles[0] === 'SPENDING_APPROVER'
  const [decision, setDecision] = useState<SpendDecision>()
  const [selection, setSelection] = useState<ChecklistSelection>({ answers: {} })
  const { answers } = selection
  const [reason, setReason] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryError, setRecoveryError] = useState(false)
  const [recoveryFailure, setRecoveryFailure] = useState<unknown>()
  const [pendingDecision, setPendingDecision] = useState<PendingDecision>()
  const submissionStarted = useRef(false)
  const recoveryStarted = useRef(false)
  const confirmedMismatch = useRef<unknown>(undefined)
  const { detail, policy, decide } = useSpendApproval(requestId, !!isApprover)

  const approval = detail.data
  const checklist = policy.data?.step.checklist ?? []
  const checklistReady = !!policy.data && !policy.isPending && !policy.isFetching && !policy.isError
  const hasNoAnswer = checklist.some((item) => item.check === 'PERSON' && answers[item.code] === 'NO')
  const checklistComplete = checklist.every((item) => item.check === 'SYSTEM' || answers[item.code] !== undefined)
  const isGroup = approval?.request.beneficiary === null
  const { error: mutationError, isPending: mutationPending, data: result } = decide
  const previousDecision = decide.variables
  const mismatch =
    previousDecision?.body.decision === 'APPROVE' ? readPolicyCrossCheck(mutationError, requestId) : undefined
  const inFlight = mutationPending || (submissionStarted.current && !mutationError && !result)
  const submissionLocked = !!mutationError || !!result
  usePreventRemove(inFlight, () => undefined)
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => inFlight || (submissionStarted.current && !mutationError && !result)
      )
      return () => subscription.remove()
    }, [inFlight, mutationError, result])
  )
  const requiresReason = !!decision && decision !== 'APPROVE'
  const reasonNeeded = requiresReason && !hasNoAnswer && reason.trim().length === 0
  const approvalBlocked = hasNoAnswer && decision === 'APPROVE'
  const individualPending =
    !!approval?.request.beneficiary && !detail.isFetching && !detail.isError && approval.step.state === 'PENDING'
  const canConfirm =
    !!decision &&
    individualPending &&
    checklistReady &&
    checklistComplete &&
    !approvalBlocked &&
    !reasonNeeded &&
    !mutationPending &&
    !submissionLocked
  const confirmationReady =
    !!pendingDecision &&
    canConfirm &&
    pendingDecision.stepId === approval?.step.id &&
    pendingDecision.body.checklist.policyVersionId === policy.data?.policyVersionId &&
    pendingDecision.body.decision === decision

  const crossCheckReady =
    !!mismatch &&
    !!previousDecision &&
    individualPending &&
    checklistReady &&
    previousDecision.stepId === approval?.step.id &&
    previousDecision.body.checklist.policyVersionId === policy.data?.policyVersionId &&
    previousDecision.body.checklist.answers.some(
      (answer) => answer.itemCode === mismatch.confirmation.questionCode && answer.answer === 'YES'
    )

  function resetDecision() {
    setDecision(undefined)
    setSelection({ answers: {} })
    setReason('')
  }

  function toggleAllYes() {
    const personItems = checklist.filter((item) => item.check === 'PERSON')
    setSelection((current) => toggleChecklistYes(current, personItems))
  }

  function checklistBody() {
    if (!policy.data) throw new Error('Spending checklist is unavailable')
    return {
      policyVersionId: policy.data.policyVersionId,
      answers: checklist.map((item) => {
        const answer = item.check === 'SYSTEM' ? 'YES' : answers[item.code]
        if (!answer) throw new Error('Incomplete spending approval checklist')
        return { itemCode: item.code, answer }
      })
    }
  }

  async function reloadChangedPolicy() {
    if (recoveryStarted.current || !isPolicyConflict(mutationError)) return
    const previous = decide.variables
    if (!previous) return
    recoveryStarted.current = true
    setRecoveryBusy(true)
    setRecoveryError(false)
    setRecoveryFailure(undefined)
    resetDecision()
    const [updatedPolicy, updatedDetail] = await Promise.all([policy.refetch(), detail.refetch()])
    recoveryStarted.current = false
    setRecoveryBusy(false)
    if (
      updatedPolicy.isError ||
      !updatedPolicy.data ||
      updatedPolicy.data.policyVersionId === previous.body.checklist.policyVersionId ||
      updatedDetail.isError ||
      !updatedDetail.data ||
      updatedDetail.data.step.id !== previous.stepId ||
      updatedDetail.data.step.state !== 'PENDING' ||
      !updatedDetail.data.request.beneficiary
    ) {
      setRecoveryError(true)
      setRecoveryFailure(updatedPolicy.isError ? updatedPolicy.error : updatedDetail.error)
      return
    }
    decide.reset()
    submissionStarted.current = false
  }

  function openConfirmation() {
    if (!approval || !canConfirm || !decision || submissionStarted.current || pendingDecision) return
    const body: SpendDecisionBodyDto = {
      decision,
      checklist: checklistBody(),
      ...(decision !== 'APPROVE' && reason.trim() ? { reason: reason.trim() } : {})
    }
    setPendingDecision({ stepId: approval.step.id, body })
  }

  function submitDecision() {
    if (!pendingDecision || !confirmationReady || submissionStarted.current) return
    submissionStarted.current = true
    confirmedMismatch.current = undefined
    decide.mutate(
      { id: requestId, stepId: pendingDecision.stepId, body: pendingDecision.body },
      { onSettled: () => setPendingDecision(undefined) }
    )
  }

  function confirmCrossCheck(confirmation: PolicyConfirmation) {
    if (!crossCheckReady || confirmedMismatch.current === mutationError) return
    confirmedMismatch.current = mutationError
    decide.mutate({
      ...previousDecision,
      body: { ...previousDecision.body, confirmations: [confirmation] }
    })
  }

  function reviewCrossCheck() {
    decide.reset()
    submissionStarted.current = false
  }

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (session.state === 'authenticated' && account && !isApprover) return <Redirect href='/home' />

  const appName =
    approval?.request.plan?.applicationName ?? approval?.request.softwareName ?? t('spending.live.unnamed')

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <BackButton
          disabled={inFlight}
          label={t('common.back')}
          onPress={() => goBackOr(router, { pathname: '/spending-approvals/[requestId]', params: { requestId } })}
        />
        <View style={styles.hero}>
          <Text style={styles.kicker}>{t('spending.live.makeDecision')}</Text>
          <Text accessibilityRole='header' style={styles.title}>
            {appName}
          </Text>
        </View>
        {result ? (
          <View accessibilityRole='alert' style={styles.successCard}>
            <Text style={styles.successText}>{apiSuccessMessage(result, t('spending.live.decisionSucceeded'))}</Text>
          </View>
        ) : crossCheckReady ? (
          <PolicyCrossCheckNotice
            key={decide.submittedAt}
            mismatch={mismatch}
            beneficiaryName={approval?.request.beneficiary?.fullName}
            onConfirm={confirmCrossCheck}
            onReview={reviewCrossCheck}
          />
        ) : mutationError ? (
          <View style={styles.errorCard}>
            <ApiErrorNotice
              error={mutationError}
              fallback={t(getMutationErrorKey(mutationError))}
              style={styles.errorText}
            />
            {isPolicyConflict(mutationError) ? (
              <>
                <ActionButton
                  label={t('spending.live.reloadPolicy')}
                  disabled={recoveryBusy}
                  onPress={() => void reloadChangedPolicy()}
                />
                {recoveryError ? (
                  <ApiErrorNotice
                    error={recoveryFailure}
                    fallback={t('spending.live.policyReloadFailed')}
                    style={styles.errorText}
                  />
                ) : null}
              </>
            ) : (
              <ActionButton
                label={t('spending.live.openQueue')}
                onPress={() => router.dismissTo('/spending-approvals')}
              />
            )}
          </View>
        ) : mutationPending && !pendingDecision ? (
          <LoadingState label={t('spending.live.submitting')} />
        ) : detail.isPending ? (
          <LoadingState label={t('spending.live.detailLoading')} />
        ) : detail.isError || !approval ? (
          <View style={styles.notice}>
            <ApiErrorNotice error={detail.error} fallback={t('spending.live.detailError')} style={styles.bodyText} />
            <ActionButton label={t('account.retry')} onPress={() => void detail.refetch()} />
          </View>
        ) : isGroup ? (
          <Text accessibilityRole='alert' style={styles.noticeText}>
            {t('spending.live.groupWebOnly')}
          </Text>
        ) : approval.step.state !== 'PENDING' ? (
          <Text accessibilityRole='alert' style={styles.noticeText}>
            {t('spending.live.notPending')}
          </Text>
        ) : (
          <DecisionForm
            answers={answers}
            canConfirm={canConfirm}
            checklist={checklist}
            checklistComplete={checklistComplete}
            checklistError={policy.isError}
            checklistFailure={policy.error}
            checklistLoading={policy.isPending || policy.isFetching}
            decision={decision}
            hasNoAnswer={hasNoAnswer}
            oneStep={approval.routing.mode === 'ONE_STEP'}
            loading={mutationPending}
            onAnswer={(code, answer) =>
              setSelection((current) =>
                current.answers[code] === answer ? current : { answers: { ...current.answers, [code]: answer } }
              )
            }
            onAnswerAll={toggleAllYes}
            onChooseDecision={setDecision}
            onReasonChange={setReason}
            onRetryChecklist={() => void policy.refetch()}
            onSubmit={openConfirmation}
            reason={reason}
            reasonNeeded={reasonNeeded}
          />
        )}
      </KeyboardAwareScrollView>
      <ConfirmationDialog
        visible={!!pendingDecision}
        title={t(
          pendingDecision?.body.decision === 'APPROVE'
            ? 'spending.live.confirmApprove'
            : pendingDecision?.body.decision === 'REJECT'
              ? 'spending.live.confirmReject'
              : 'spending.live.confirmReturn'
        )}
        message={t('common.confirmation.decisionMessage')}
        cancelLabel={t('common.confirmation.review')}
        confirmLabel={t('common.confirmation.send')}
        onCancel={() => setPendingDecision(undefined)}
        onConfirm={submitDecision}
        busy={inFlight}
        disabled={!confirmationReady}
        destructive={pendingDecision?.body.decision === 'REJECT'}
      />
      {result ? (
        <View style={styles.footer}>
          <PressableFeedback
            accessibilityRole='button'
            onPress={() => router.dismissTo('/spending-approvals')}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>{t('spending.live.done')}</Text>
          </PressableFeedback>
        </View>
      ) : null}
    </SafeAreaView>
  )
}
