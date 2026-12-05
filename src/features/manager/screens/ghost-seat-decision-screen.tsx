import { usePreventRemove } from '@react-navigation/native'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackHandler, Platform, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import type { GhostSeatDecisionBodyDto } from '@/shared/api/generated/contracts/ghost-seats'
import { apiErrorInfo } from '@/shared/api/api-error'
import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { ChecklistQuestion } from '@/shared/ui/checklist-question'
import { ConfirmationDialog } from '@/shared/ui/confirmation-dialog'
import { KeyboardAwareScrollView } from '@/shared/ui/keyboard-aware-scroll-view'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { createNeedApprovalStyles } from '../components/need-approval-styles'
import {
  useGhostSeatAccess,
  useGhostSeatDecision,
  useGhostSeatPolicy,
  useGhostSeatRecommendation
} from '../hooks/use-ghost-seats'
import { formatGhostDate, ghostBusinessDate, ghostDecisionChoices, validExemptionDate } from '../model/ghost-seat.model'

type Body = Omit<GhostSeatDecisionBodyDto, 'items'>

export function GhostSeatDecisionScreen({ recommendationId }: { recommendationId: string }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const { session, profile, permitted } = useGhostSeatAccess()
  const { detail, assigned, pending } = useGhostSeatRecommendation(recommendationId, permitted)
  const available =
    permitted &&
    pending &&
    Boolean(assigned.data) &&
    !detail.isError &&
    !assigned.isError &&
    !assigned.isFetching &&
    !detail.isFetching
  const policy = useGhostSeatPolicy(available)
  const mutation = useGhostSeatDecision(recommendationId)
  const [answerSet, setAnswerSet] = useState<{ version: string; values: Record<string, 'YES' | 'NO'> }>()
  const [choice, setChoice] = useState<Body['choice']>()
  const [reason, setReason] = useState('')
  const [date, setDate] = useState('')
  const [confirmed, setConfirmed] = useState<Body>()
  const [reclaimDenied, setReclaimDenied] = useState(false)
  const [recoveryFailed, setRecoveryFailed] = useState(false)
  const sending = useRef(false)
  const busy = mutation.isPending
  usePreventRemove(busy, () => undefined)
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => busy || sending.current)
      return () => subscription.remove()
    }, [busy])
  )

  const questions = policy.data?.step.checklist ?? []
  const version = policy.data?.policyVersionId
  const answers = answerSet?.version === version ? answerSet?.values : undefined
  const hasNo = questions.some((question) => question.check === 'PERSON' && answers?.[question.code] === 'NO')
  const choices = ghostDecisionChoices(hasNo, !reclaimDenied)
  const today = ghostBusinessDate()
  const dateValid = choice !== 'EXEMPT' || validExemptionDate(date.trim(), today)
  const ready =
    available &&
    !policy.isError &&
    !policy.isFetching &&
    !!version &&
    !!questions.length &&
    !!choice &&
    choices.includes(choice) &&
    reason.trim().length >= 3 &&
    reason.trim().length <= 1000 &&
    dateValid &&
    questions.every((question) => question.check === 'SYSTEM' || answers?.[question.code])
  const errorCode = apiErrorInfo(mutation.error).code
  const profileOrRequestError = profile.error ?? detail.error ?? assigned.error
  const gone = apiErrorInfo(detail.error).status === 403 || errorCode === 'GHOST_SEAT.NOT_DECIDER'
  const returnToQueue = () => router.dismissTo('/ghost-seats')

  function confirm() {
    if (
      sending.current ||
      !ready ||
      !confirmed ||
      confirmed.checklist.policyVersionId !== version ||
      confirmed.choice !== choice ||
      confirmed.reason !== reason.trim() ||
      mutation.isError ||
      mutation.isSuccess
    )
      return
    sending.current = true
    mutation.mutate(confirmed, {
      onSettled: () => {
        sending.current = false
        setConfirmed(undefined)
      }
    })
  }

  function prepare() {
    if (!ready || !version || !choice || sending.current || confirmed) return
    setConfirmed({
      choice,
      reason: reason.trim(),
      ...(choice === 'EXEMPT' ? { exemptUntil: date.trim() } : {}),
      checklist: {
        policyVersionId: version,
        answers: questions.map((question) => ({
          itemCode: question.code,
          answer: question.check === 'SYSTEM' ? 'YES' : (answers?.[question.code] ?? 'NO')
        }))
      }
    })
  }

  async function reloadPolicy() {
    const previous = mutation.variables?.checklist.policyVersionId
    setRecoveryFailed(false)
    const result = await policy.refetch()
    if (result.isError || !result.data || result.data.policyVersionId === previous) {
      setRecoveryFailed(true)
      return
    }
    setAnswerSet(undefined)
    mutation.reset()
  }

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !permitted) return <Redirect href='/home' />
  if (gone) return <Redirect href='/ghost-seats' />
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <BackButton
          label={t('common.back')}
          disabled={busy}
          onPress={() =>
            goBackOr(router, { pathname: '/ghost-seats/[recommendationId]', params: { recommendationId } })
          }
        />
        <Text accessibilityRole='header' style={styles.pageTitle}>
          {t('manager.live.makeDecision')}
        </Text>
        {detail.data ? (
          <Text style={styles.name}>
            {detail.data.application.applicationName} · {detail.data.plan.planName}
          </Text>
        ) : null}
        {assigned.data?.selfSeat || mutation.data?.selfDecided ? (
          <Text style={styles.summaryLabel}>{t('manager.ghost.selfSeat')}</Text>
        ) : null}
        {mutation.isSuccess ? (
          <Text accessibilityRole='summary' style={styles.success}>
            {t(`manager.ghost.outcomes.${mutation.data.outcome}`, {
              date: formatGhostDate(mutation.data.notBefore, i18n.language) ?? t('licenses.live.dateUnavailable')
            })}
          </Text>
        ) : mutation.isError ? (
          <>
            <ApiErrorNotice
              error={mutation.error}
              fallback={t(errorCode === 'GHOST_SEAT.PAUSED' ? 'manager.ghost.paused' : 'manager.ghost.decisionError')}
            />
            {recoveryFailed ? <Text style={styles.error}>{t('manager.live.policyReloadError')}</Text> : null}
            {errorCode === 'POLICY.VERSION_CHANGED' ? (
              <PressableFeedback
                accessibilityRole='button'
                disabled={policy.isFetching}
                style={styles.outline}
                onPress={() => void reloadPolicy()}
              >
                <Text style={styles.link}>{t('manager.live.reloadChecklist')}</Text>
              </PressableFeedback>
            ) : errorCode &&
              [
                'GHOST_SEAT.SEAT_NOT_REVOCABLE',
                'GHOST_SEAT.EXEMPTION_REQUIRED',
                'GHOST_SEAT.EXEMPTION_TOO_LONG',
                'VALIDATION_ERROR',
                'POLICY.CHECKLIST_HAS_NO',
                'POLICY.CHECKLIST_INCOMPLETE'
              ].includes(errorCode) ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.outline}
                onPress={() => {
                  if (errorCode === 'GHOST_SEAT.SEAT_NOT_REVOCABLE') setReclaimDenied(true)
                  if (errorCode === 'POLICY.CHECKLIST_HAS_NO' || errorCode === 'POLICY.CHECKLIST_INCOMPLETE')
                    setAnswerSet(undefined)
                  setChoice(undefined)
                  mutation.reset()
                }}
              >
                <Text style={styles.link}>{t('common.confirmation.review')}</Text>
              </PressableFeedback>
            ) : null}
          </>
        ) : busy ? (
          <LoadingState label={t('manager.ghost.savingDecision')} />
        ) : profileOrRequestError ? (
          <>
            <ApiErrorNotice error={profileOrRequestError} fallback={t('manager.ghost.detailError')} />
            <PressableFeedback
              accessibilityRole='button'
              style={styles.outline}
              onPress={() =>
                void (profile.isError ? profile.refetch() : detail.isError ? detail.refetch() : assigned.refetch())
              }
            >
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : profile.isPending || detail.isPending || (pending && assigned.isPending) ? (
          <LoadingState label={t('manager.ghost.loading')} />
        ) : !assigned.data || !pending ? (
          <Text style={styles.muted}>
            {t(detail.data?.state === 'PAUSED' ? 'manager.ghost.paused' : 'manager.ghost.unavailable')}
          </Text>
        ) : (
          <>
            <View style={styles.card}>
              <Text accessibilityRole='header' style={styles.name}>
                {t('manager.ghost.checklist')}
              </Text>
              {policy.isError ? (
                <>
                  <ApiErrorNotice error={policy.error} fallback={t('manager.live.checklistError')} />
                  <PressableFeedback
                    accessibilityRole='button'
                    style={styles.outline}
                    onPress={() => void policy.refetch()}
                  >
                    <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                  </PressableFeedback>
                </>
              ) : policy.isPending ? (
                <LoadingState label={t('manager.live.checklistLoading')} />
              ) : (
                questions.map((question) => (
                  <ChecklistQuestion
                    key={question.code}
                    text={question.text}
                    system={question.check === 'SYSTEM'}
                    answer={answers?.[question.code]}
                    disabled={policy.isFetching}
                    noLabel={t('manager.live.no')}
                    yesLabel={t('manager.live.yes')}
                    systemLabel={t('manager.live.systemYes')}
                    onAnswer={(answer) => {
                      if (version) setAnswerSet({ version, values: { ...answers, [question.code]: answer } })
                    }}
                  />
                ))
              )}
            </View>
            {hasNo ? <Text style={styles.error}>{t('manager.ghost.noBlocksKeep')}</Text> : null}
            {choices.map((option) => (
              <PressableFeedback
                accessibilityRole='radio'
                accessibilityState={{ checked: choice === option }}
                key={option}
                style={choice === option ? styles.primary : styles.outline}
                onPress={() => setChoice(option)}
              >
                <Text style={choice === option ? styles.primaryText : styles.link}>
                  {t(`manager.ghost.choice.${option}`)}
                </Text>
              </PressableFeedback>
            ))}
            <TextInput
              accessibilityLabel={t('manager.ghost.reason')}
              placeholder={t('manager.ghost.reason')}
              placeholderTextColor={colors.muted}
              maxLength={1000}
              multiline
              style={styles.input}
              value={reason}
              onChangeText={setReason}
            />
            {choice === 'EXEMPT' ? (
              <>
                <TextInput
                  accessibilityLabel={t('manager.ghost.exemptUntil')}
                  placeholder={t('manager.ghost.exemptUntil')}
                  placeholderTextColor={colors.muted}
                  maxLength={10}
                  style={[styles.input, { minHeight: 44 }]}
                  value={date}
                  onChangeText={setDate}
                />
                {date && !dateValid ? <Text style={styles.error}>{t('manager.ghost.exemptInvalid')}</Text> : null}
              </>
            ) : null}
          </>
        )}
      </KeyboardAwareScrollView>
      {mutation.isSuccess || mutation.isError || available ? (
        <View style={styles.footer}>
          {mutation.isSuccess || mutation.isError ? (
            <PressableFeedback accessibilityRole='button' onPress={returnToQueue} style={styles.primary}>
              <Text style={styles.primaryText}>{t('manager.live.done')}</Text>
            </PressableFeedback>
          ) : (
            <PressableFeedback
              accessibilityRole='button'
              accessibilityState={{ disabled: !ready || busy, busy }}
              disabled={!ready || busy}
              onPress={prepare}
              style={[styles.primary, (!ready || busy) && styles.disabled]}
            >
              <Text style={styles.primaryText}>{t('manager.live.confirm')}</Text>
            </PressableFeedback>
          )}
        </View>
      ) : null}
      <ConfirmationDialog
        visible={!!confirmed}
        title={t('manager.live.confirm')}
        message={t(
          confirmed?.choice === 'RECLAIM' ? 'manager.ghost.confirmReclaim' : 'common.confirmation.decisionMessage'
        )}
        cancelLabel={t('common.confirmation.review')}
        confirmLabel={t('common.confirmation.send')}
        onCancel={() => setConfirmed(undefined)}
        onConfirm={confirm}
        busy={busy}
        disabled={!ready}
        destructive={confirmed?.choice === 'RECLAIM'}
      />
    </SafeAreaView>
  )
}
