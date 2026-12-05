import { usePreventRemove } from '@react-navigation/native'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, Platform, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { useSession } from '@/shared/api/session-context'
import type { NeedDecisionBodyDto } from '@/shared/api/generated/contracts/access-requests'
import { apiErrorMessage, apiSuccessMessage } from '@/shared/api/api-message'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { toggleChecklistYes, type ChecklistSelection } from '@/shared/lib/checklist-answers'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { BackButton } from '@/shared/ui/back-button'
import { ChecklistQuestion } from '@/shared/ui/checklist-question'
import { ChecklistToolbar } from '@/shared/ui/checklist-toolbar'
import { Collapsible } from '@/shared/ui/collapsible'
import { ConfirmationDialog } from '@/shared/ui/confirmation-dialog'
import { ErrorReference } from '@/shared/ui/error-reference'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import { KeyboardAwareScrollView } from '@/shared/ui/keyboard-aware-scroll-view'

import { readPolicyCrossCheck, type PolicyConfirmation } from '@/entities/access-request/policy-cross-check'
import { PolicyCrossCheckNotice } from '@/entities/access-request/policy-cross-check-notice'

import { useSpendSubmission } from '../hooks/use-spend-submission'
import { createNeedApprovalStyles } from '../components/need-approval-styles'
import { useAssignedNeedApproval, useNeedApproval } from '../hooks/use-live-need-approvals'
import {
  decisionRefusal,
  isDecidableNeedType,
  isOpenNeedStep,
  policyVersionChanged
} from '../model/need-decision.model'

// The outcome, policy checklist and reason for one assigned individual request.
export function NeedDecisionScreen({ requestId }: { requestId: string }) {
  const { colors: mobileColors } = useMobileTheme()
  const styles = createNeedApprovalStyles(mobileColors)
  const { t } = useTranslation()
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const isManager = profile.data?.roles.length === 1 && profile.data.roles[0] === 'MANAGER' && !profile.isError
  const hasScope = isManager && !!profile.data?.managerScope
  const [checklistOpen, setChecklistOpen] = useState(true)
  const [choice, setChoice] = useState<'APPROVE' | 'REJECT' | 'RETURN'>()
  const [response, setResponse] = useState<ChecklistSelection & { version: string }>()
  const [reason, setReason] = useState('')
  const [validation, setValidation] = useState(false)
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryError, setRecoveryError] = useState(false)
  const [recoveryFailure, setRecoveryFailure] = useState<unknown>()
  const [pendingDecision, setPendingDecision] = useState<{ stepId: string; body: NeedDecisionBodyDto }>()
  const sent = useRef(false)
  const recovering = useRef(false)
  const assigned = useAssignedNeedApproval(requestId, hasScope)
  const item = assigned.data
  const decidable = !!item && isDecidableNeedType(item.type) && item.stepKind === 'NEED'
  const { detail, policy, decision } = useNeedApproval(decidable ? requestId : undefined, hasScope)
  const spend = useSpendSubmission()
  const canSubmitSpend = decision.isSuccess && decision.data.state === 'AWAITING_SPEND_SUBMISSION'
  const spendStarted = useRef(false)
  const spendResult = spend.data
  const mismatch = decision.isError ? readPolicyCrossCheck(decision.error, requestId) : undefined
  const request = decision.data ?? detail.data
  const checklist = policy.data?.step.checklist
  const answers = response && response.version === policy.data?.policyVersionId ? response.answers : {}
  const complete =
    !policy.isError &&
    !policy.isFetching &&
    !!checklist?.length &&
    checklist.every((entry) => entry.check === 'SYSTEM' || !!answers[entry.code])
  const personItems = checklist?.filter((entry) => entry.check === 'PERSON') ?? []
  const hasNo = checklist?.some((entry) => entry.check === 'PERSON' && answers[entry.code] === 'NO') ?? false
  const open = !!item && !!request && !detail.isError && isOpenNeedStep(request, item)
  const canDecide = hasScope && open && request?.type !== 'GROUP_GRANT'
  const inFlight = decision.isPending || spend.isPending || (sent.current && !decision.isError && !decision.isSuccess)
  usePreventRemove(inFlight, () => undefined)
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => inFlight || (sent.current && !decision.isError && !decision.isSuccess)
      )
      return () => subscription.remove()
    }, [decision.isError, decision.isSuccess, inFlight])
  )
  const locked = inFlight || decision.isError || decision.isSuccess
  const refusal = decision.isError ? decisionRefusal(decision.error) : undefined

  function submitSpend() {
    if (!hasScope || !canSubmitSpend || spendStarted.current) return
    spendStarted.current = true
    spend.mutate(
      { kind: 'batch', body: { requestIds: [requestId] } },
      {
        onSuccess: (result) => {
          if (result.outcome === 'AWAITING_RESERVE_CONFIRMATION')
            router.push({ pathname: '/spend-submission/review', params: { requestId } })
        }
      }
    )
  }

  function confirmCrossCheck(confirmation: PolicyConfirmation) {
    const original = decision.variables
    if (
      !mismatch ||
      !original ||
      original.body.decision !== 'APPROVE' ||
      !canDecide ||
      decision.isPending ||
      policy.isError ||
      policy.isFetching ||
      detail.isFetching ||
      assigned.isFetching ||
      original.body.checklist.policyVersionId !== policy.data?.policyVersionId
    )
      return
    sent.current = true
    decision.mutate({ ...original, body: { ...original.body, confirmations: [confirmation] } })
  }

  function reviewCrossCheck() {
    sent.current = false
    decision.reset()
    setChoice(undefined)
  }
  const blocked = locked || !canDecide || !complete || (choice === 'APPROVE' && hasNo)
  const confirmationReady =
    !!pendingDecision &&
    !blocked &&
    !detail.isFetching &&
    pendingDecision.stepId === request?.needStep.id &&
    pendingDecision.body.checklist.policyVersionId === policy.data?.policyVersionId &&
    pendingDecision.body.decision === choice

  async function reloadChangedPolicy() {
    if (recovering.current || !decision.isError || !policyVersionChanged(decision.error)) return
    const previousVersion = decision.variables?.body.checklist.policyVersionId
    recovering.current = true
    setRecoveryBusy(true)
    setRecoveryError(false)
    setRecoveryFailure(undefined)
    setResponse(undefined)
    const [updatedPolicy, updatedDetail] = await Promise.all([policy.refetch(), detail.refetch()])
    recovering.current = false
    setRecoveryBusy(false)
    if (
      updatedPolicy.isError ||
      updatedDetail.isError ||
      !previousVersion ||
      !updatedPolicy.data ||
      updatedPolicy.data.policyVersionId === previousVersion
    ) {
      setRecoveryError(true)
      setRecoveryFailure(
        updatedPolicy.isError ? updatedPolicy.error : updatedDetail.isError ? updatedDetail.error : undefined
      )
      return
    }
    sent.current = false
    decision.reset()
  }

  function openConfirmation() {
    if (
      !choice ||
      !item ||
      !canDecide ||
      !policy.data ||
      !checklist ||
      !complete ||
      locked ||
      sent.current ||
      pendingDecision
    )
      return
    if (choice === 'APPROVE' && hasNo) return
    if (choice !== 'APPROVE' && !hasNo && (reason.trim().length < 1 || reason.trim().length > 1000)) {
      setValidation(true)
      return
    }
    setValidation(false)
    setPendingDecision({
      stepId: item.stepId,
      body: {
        decision: choice,
        ...(choice !== 'APPROVE' && reason.trim() ? { reason: reason.trim() } : {}),
        checklist: {
          policyVersionId: policy.data.policyVersionId,
          answers: checklist.map((entry) => ({
            itemCode: entry.code,
            answer: entry.check === 'SYSTEM' ? 'YES' : answers[entry.code]
          }))
        }
      }
    })
  }

  function confirm() {
    if (!pendingDecision || !confirmationReady || sent.current) return
    sent.current = true
    decision.mutate({ id: requestId, body: pendingDecision.body }, { onSettled: () => setPendingDecision(undefined) })
  }

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !isManager) return <Redirect href='/my-software' />

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <BackButton
          disabled={inFlight}
          label={t('common.back')}
          onPress={() => goBackOr(router, { pathname: '/live-need-approvals/[requestId]', params: { requestId } })}
        />
        <View style={styles.titleBlock}>
          <Text style={styles.kicker}>{t('manager.live.makeDecision')}</Text>
          {request ? (
            <Text accessibilityRole='header' style={styles.pageTitle}>
              {request.plan?.applicationName ?? request.proposal?.softwareName ?? t('requests.live.unnamed')}
            </Text>
          ) : null}
          {request ? (
            <Text style={styles.muted}>
              {t('manager.live.requestedBy', { name: request.beneficiary?.fullName ?? request.requester.fullName })}
            </Text>
          ) : null}
        </View>
        {!decision.isSuccess && (!hasScope || assigned.isPending || (decidable && detail.isPending)) ? (
          <LoadingState label={t('manager.live.loading')} />
        ) : !decision.isSuccess && assigned.isError ? (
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
        ) : !decidable && !decision.isSuccess ? (
          <Text accessibilityRole='alert' style={styles.error}>
            {t('manager.live.notificationUnavailable')}
          </Text>
        ) : (!decision.isSuccess && detail.isError) || !request ? (
          <View style={styles.card}>
            <ApiErrorNotice error={detail.error} fallback={t('manager.live.detailError')} style={styles.error} />
            <PressableFeedback accessibilityRole='button' onPress={() => void detail.refetch()} style={styles.action}>
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </View>
        ) : (
          <>
            {decision.isSuccess ? (
              <Text accessibilityRole='summary' style={styles.success}>
                {apiSuccessMessage(decision.data, t('manager.live.saved'))}
              </Text>
            ) : null}
            {spendResult ? (
              <View style={styles.card}>
                <Text style={styles.summaryLabel}>{t(`manager.submission.outcome.${spendResult.outcome}`)}</Text>
                {spendResult.reasons.map((reason) => (
                  <Text key={reason} style={styles.error}>
                    {t(`manager.submission.reason.${reason}`)}
                  </Text>
                ))}
              </View>
            ) : null}
            {spend.isError ? <ApiErrorNotice error={spend.error} fallback={t('manager.submission.sendError')} /> : null}
            {mismatch ? (
              <PolicyCrossCheckNotice
                key={decision.submittedAt}
                mismatch={mismatch}
                beneficiaryName={request.beneficiary?.fullName}
                onConfirm={confirmCrossCheck}
                onReview={reviewCrossCheck}
              />
            ) : decision.isError ? (
              policyVersionChanged(decision.error) ? (
                <View>
                  <ApiErrorNotice
                    error={decision.error}
                    fallback={t('manager.live.policyChanged')}
                    style={styles.error}
                  />
                  {recoveryError ? (
                    <ApiErrorNotice
                      error={recoveryFailure}
                      fallback={t('manager.live.policyReloadError')}
                      style={styles.error}
                    />
                  ) : null}
                  <PressableFeedback
                    accessibilityRole='button'
                    disabled={recoveryBusy}
                    accessibilityState={{ disabled: recoveryBusy, busy: recoveryBusy }}
                    onPress={() => void reloadChangedPolicy()}
                    style={styles.action}
                  >
                    <Text style={styles.link}>{t('manager.live.reloadChecklist')}</Text>
                  </PressableFeedback>
                </View>
              ) : (
                <>
                  <Text accessibilityRole='alert' style={styles.error}>
                    {apiErrorMessage(
                      decision.error,
                      refusal ? t(`manager.live.${refusal}`) : t('manager.live.uncertain')
                    )}
                  </Text>
                  <ErrorReference error={decision.error} />
                </>
              )
            ) : null}
            {!canDecide && !locked ? (
              <Text accessibilityRole='alert' style={styles.error}>
                {t('manager.live.stale')}
              </Text>
            ) : null}
            {canDecide && !locked && !choice ? (
              <View style={styles.card}>
                <Text style={styles.muted}>{t('manager.live.chooseOutcome')}</Text>
                <View style={styles.actions}>
                  <PressableFeedback
                    accessibilityRole='button'
                    onPress={() => setChoice('REJECT')}
                    style={styles.outline}
                  >
                    <Text style={styles.link}>{t('manager.live.reject')}</Text>
                  </PressableFeedback>
                  <PressableFeedback
                    accessibilityRole='button'
                    onPress={() => setChoice('RETURN')}
                    style={styles.outline}
                  >
                    <Text style={styles.link}>{t('manager.live.return')}</Text>
                  </PressableFeedback>
                  <PressableFeedback
                    accessibilityRole='button'
                    onPress={() => setChoice('APPROVE')}
                    style={styles.primary}
                  >
                    <Text style={styles.primaryText}>{t('manager.live.approve')}</Text>
                  </PressableFeedback>
                </View>
              </View>
            ) : null}
            {choice && !decision.isSuccess && !mismatch ? (
              <View style={styles.card}>
                <Text style={styles.name}>
                  {t(
                    choice === 'APPROVE'
                      ? 'manager.live.confirmApprove'
                      : choice === 'REJECT'
                        ? 'manager.live.confirmReject'
                        : 'manager.live.confirmReturn'
                  )}
                </Text>
                <Text style={styles.muted}>{t('manager.live.confirmNote')}</Text>
                {policy.isLoading ? (
                  <Text accessibilityRole='progressbar' style={styles.muted}>
                    {t('manager.live.checklistLoading')}
                  </Text>
                ) : null}
                {policy.isError ? (
                  <PressableFeedback
                    accessibilityRole='button'
                    onPress={() => void policy.refetch()}
                    style={styles.action}
                  >
                    <ApiErrorNotice
                      error={policy.error}
                      fallback={t('manager.live.checklistError')}
                      style={styles.error}
                    />
                    <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                  </PressableFeedback>
                ) : null}
                {checklist?.length ? (
                  <ChecklistToolbar
                    allYes={personItems.length > 0 && personItems.every((entry) => answers[entry.code] === 'YES')}
                    answerAllLabel={t('manager.live.answerAllYes')}
                    undoAnswerAllLabel={t('common.undoAnswerAllYes')}
                    disabled={locked || !policy.data || personItems.length === 0}
                    expanded={checklistOpen}
                    onAnswerAll={() => {
                      const version = policy.data?.policyVersionId
                      if (!version) return
                      setResponse((current) => ({
                        version,
                        ...toggleChecklistYes(current?.version === version ? current : { answers: {} }, personItems)
                      }))
                    }}
                    onToggle={() => setChecklistOpen((value) => !value)}
                    progressLabel={t('manager.live.checklistProgress', {
                      answered: personItems.filter((entry) => answers[entry.code] !== undefined).length,
                      total: personItems.length
                    })}
                    toggleLabel={t(checklistOpen ? 'manager.live.checklistCollapse' : 'manager.live.checklistExpand')}
                  />
                ) : null}
                <Collapsible expanded={checklistOpen}>
                  {checklist?.map((entry) => (
                    <ChecklistQuestion
                      key={entry.code}
                      answer={answers[entry.code]}
                      choiceRole='radio'
                      disabled={locked}
                      noLabel={t('manager.live.no')}
                      onAnswer={(answer) => {
                        const version = policy.data?.policyVersionId
                        if (!version) return
                        setResponse((current) => {
                          const previous = current?.version === version ? current : undefined
                          if (previous?.answers[entry.code] === answer) return previous
                          return { version, answers: { ...previous?.answers, [entry.code]: answer } }
                        })
                      }}
                      system={entry.check === 'SYSTEM'}
                      systemLabel={t('manager.live.systemYes')}
                      text={entry.text}
                      yesLabel={t('manager.live.yes')}
                    />
                  ))}
                </Collapsible>
                {choice === 'APPROVE' && hasNo ? (
                  <Text style={styles.error}>{t('manager.live.noBlocksApproval')}</Text>
                ) : null}
                {choice !== 'APPROVE' ? (
                  <>
                    <Text style={styles.label}>{t('manager.live.rejectReason')}</Text>
                    <TextInput
                      accessibilityLabel={t('manager.live.rejectReason')}
                      editable={!locked}
                      multiline
                      maxLength={1000}
                      value={reason}
                      onChangeText={(text) => {
                        setReason(text)
                        setValidation(false)
                      }}
                      style={styles.input}
                    />
                    {validation ? (
                      <Text accessibilityRole='alert' style={styles.error}>
                        {t('manager.live.reasonRequired')}
                      </Text>
                    ) : null}
                  </>
                ) : null}
                <View style={styles.actions}>
                  <PressableFeedback
                    accessibilityRole='button'
                    accessibilityState={{ disabled: locked }}
                    disabled={locked}
                    onPress={() => setChoice(undefined)}
                    style={[styles.outline, locked && styles.disabled]}
                  >
                    <Text style={styles.link}>{t('common.cancel')}</Text>
                  </PressableFeedback>
                  <PressableFeedback
                    accessibilityRole='button'
                    accessibilityState={{ disabled: blocked, busy: decision.isPending }}
                    disabled={blocked}
                    onPress={openConfirmation}
                    style={[styles.primary, blocked && styles.disabled]}
                  >
                    <Text style={styles.primaryText}>{t('manager.live.confirm')}</Text>
                  </PressableFeedback>
                </View>
              </View>
            ) : null}
          </>
        )}
      </KeyboardAwareScrollView>
      <ConfirmationDialog
        visible={!!pendingDecision}
        title={t(
          pendingDecision?.body.decision === 'APPROVE'
            ? 'manager.live.confirmApprove'
            : pendingDecision?.body.decision === 'REJECT'
              ? 'manager.live.confirmReject'
              : 'manager.live.confirmReturn'
        )}
        message={t('common.confirmation.decisionMessage')}
        cancelLabel={t('common.confirmation.review')}
        confirmLabel={t('common.confirmation.send')}
        onCancel={() => setPendingDecision(undefined)}
        onConfirm={confirm}
        busy={inFlight}
        disabled={!confirmationReady}
        destructive={pendingDecision?.body.decision === 'REJECT'}
      />
      {decision.isSuccess ? (
        <View style={styles.footer}>
          <View style={styles.actions}>
            <PressableFeedback
              accessibilityRole='button'
              disabled={inFlight}
              onPress={() => router.dismissTo('/live-need-approvals')}
              style={canSubmitSpend && !spend.isSuccess && !spend.isError ? styles.outline : styles.primary}
            >
              <Text style={canSubmitSpend && !spend.isSuccess && !spend.isError ? styles.link : styles.primaryText}>
                {t(
                  canSubmitSpend && !spend.isSuccess && !spend.isError
                    ? 'manager.submission.later'
                    : 'manager.live.done'
                )}
              </Text>
            </PressableFeedback>
            {canSubmitSpend && !spend.isSuccess && !spend.isError ? (
              <PressableFeedback
                accessibilityRole='button'
                onPress={submitSpend}
                disabled={inFlight}
                style={styles.primary}
              >
                <Text style={styles.primaryText}>{t('manager.submission.submitNow')}</Text>
              </PressableFeedback>
            ) : null}
            {spendResult?.outcome === 'AWAITING_RESERVE_CONFIRMATION' ? (
              <PressableFeedback
                accessibilityRole='button'
                onPress={() => router.push({ pathname: '/spend-submission/review', params: { requestId } })}
                style={styles.primary}
              >
                <Text style={styles.primaryText}>{t('manager.submission.reserveTitle')}</Text>
              </PressableFeedback>
            ) : null}
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  )
}
