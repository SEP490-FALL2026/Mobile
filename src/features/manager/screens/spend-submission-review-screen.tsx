import { usePreventRemove } from '@react-navigation/native'
import { Redirect, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import type { SubmitBatchBodyDtoChecklist } from '@/shared/api/generated/contracts/spend-submission'
import { apiErrorInfo } from '@/shared/api/api-error'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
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
import { SpendQueueItem } from '../components/spend-queue-item'
import {
  type SpendAction,
  useReservePolicy,
  useSpendQueueItem,
  useSpendSubmission
} from '../hooks/use-spend-submission'
import { formatCost, policyVersionChanged } from '../model/need-decision.model'
import { canConfirmSpendReserve, canSubmitSpendItem } from '../model/spend-submission.model'

export function SpendSubmissionReviewScreen({ requestId, page }: { requestId: string; page?: number }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const manager = profile.data?.roles.length === 1 && profile.data.roles[0] === 'MANAGER'
  const permitted = manager && !!profile.data?.managerScope && !profile.isError
  const queue = useSpendQueueItem(requestId, permitted, page)
  const item = !queue.isError ? queue.data : undefined
  const reserve = item?.stage === 'RESERVE_CONFIRMATION' && !item.replyNoteRequired
  const needsPolicy = Boolean(reserve || item?.budgetOutcome === 'USES_RESERVE')
  const available = Boolean(
    permitted &&
    item &&
    (reserve ? canConfirmSpendReserve(item) : canSubmitSpendItem(item)) &&
    (!needsPolicy || item.beneficiary?.employeeId !== profile.data?.employee?.id)
  )
  const policy = useReservePolicy(available && needsPolicy)
  const mutation = useSpendSubmission()
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [response, setResponse] = useState<{ version: string; answers: Record<string, 'YES' | 'NO'> }>()
  const [confirmation, setConfirmation] = useState<{ action: SpendAction; revision: string }>()
  const sending = useRef(false)
  const busy = mutation.isPending
  usePreventRemove(busy, () => undefined)
  const scopeLost = apiErrorInfo(queue.error ?? mutation.error).code === 'SPEND.NOT_HEAD'
  const refetchProfile = profile.refetch
  useEffect(() => {
    if (scopeLost) void refetchProfile()
  }, [refetchProfile, scopeLost])

  const questions = policy.data?.step.checklist ?? []
  const version = policy.data?.policyVersionId
  const answers = response?.version === version ? response?.answers : undefined
  const hasNo = questions.some((question) => question.check === 'PERSON' && answers?.[question.code] === 'NO')
  const checklist: SubmitBatchBodyDtoChecklist | undefined =
    version &&
    !policy.isError &&
    !policy.isFetching &&
    questions.length > 0 &&
    questions.every((question) => question.check === 'SYSTEM' || answers?.[question.code] === 'YES')
      ? { policyVersionId: version, answers: questions.map(({ code }) => ({ itemCode: code, answer: 'YES' })) }
      : undefined
  const replyRequired = Boolean(item?.replyNoteRequired)
  const ready =
    available &&
    !queue.isFetching &&
    (!needsPolicy ||
      (!!checklist && reason.trim().length > 0 && reason.trim().length <= 500 && !/[\r\n]/.test(reason))) &&
    (!replyRequired || (note.trim().length > 0 && note.trim().length <= 1000))
  const formLocked = busy || mutation.isError || mutation.isSuccess
  const revision = JSON.stringify(item)
  const confirmReady =
    ready &&
    confirmation?.revision === revision &&
    confirmation.action.body.checklist?.policyVersionId === checklist?.policyVersionId

  function prepare() {
    if (!ready || formLocked || sending.current || confirmation) return
    const action: SpendAction =
      reserve && checklist
        ? { kind: 'reserve', id: requestId, body: { reason: reason.trim(), checklist } }
        : {
            kind: 'batch',
            body: {
              requestIds: [requestId],
              ...(checklist ? { reserveConfirmations: [{ requestId, reason: reason.trim() }], checklist } : {}),
              ...(replyRequired ? { replyNotes: [{ requestId, note: note.trim() }] } : {})
            }
          }
    setConfirmation({ revision, action })
  }

  function confirm() {
    if (!confirmation || !confirmReady || sending.current || formLocked) return
    sending.current = true
    mutation.mutate(confirmation.action, {
      onSettled: () => {
        setConfirmation(undefined)
        sending.current = false
      }
    })
  }

  async function reloadPolicy() {
    const previous = mutation.variables?.body.checklist?.policyVersionId
    const updated = await policy.refetch()
    if (!updated.isError && updated.data && updated.data.policyVersionId !== previous) {
      setResponse(undefined)
      mutation.reset()
    }
  }

  const back = () => {
    if (!busy && !sending.current) goBackOr(router, { pathname: '/live-need-approvals', params: { queue: 'spending' } })
  }
  const title = t(reserve ? 'manager.submission.reserveTitle' : 'manager.submission.review')

  if (session.state === 'anonymous') return <Redirect href='/' />
  if (profile.data && !profile.isError && !manager) return <Redirect href='/home' />
  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safe}>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={back} />
        <Text accessibilityRole='header' style={styles.pageTitle}>
          {mutation.isSuccess ? t('manager.submission.result') : title}
        </Text>
        {mutation.isSuccess ? (
          <View style={styles.card}>
            <Text style={mutation.data.outcome === 'SENT_TO_APPROVER' ? styles.success : styles.summaryLabel}>
              {t(`manager.submission.outcome.${mutation.data.outcome}`)}
            </Text>
            {mutation.data.reasons.map((reason) => (
              <Text key={reason} style={styles.error}>
                {t(`manager.submission.reason.${reason}`)}
              </Text>
            ))}
            {mutation.data.outcome === 'AWAITING_RESERVE_CONFIRMATION' && reserve && available ? (
              <PressableFeedback
                accessibilityRole='button'
                onPress={() => {
                  setReason('')
                  setResponse(undefined)
                  mutation.reset()
                }}
                style={styles.outline}
              >
                <Text style={styles.link}>{t('manager.submission.reserveTitle')}</Text>
              </PressableFeedback>
            ) : null}
          </View>
        ) : mutation.isError ? (
          <View style={styles.card}>
            <ApiErrorNotice error={mutation.error} fallback={t('manager.submission.sendError')} />
            {policyVersionChanged(mutation.error) ? (
              <PressableFeedback
                accessibilityRole='button'
                disabled={policy.isFetching}
                onPress={() => void reloadPolicy()}
                style={styles.outline}
              >
                <Text style={styles.link}>{t('manager.live.reloadChecklist')}</Text>
              </PressableFeedback>
            ) : null}
          </View>
        ) : busy ? (
          <LoadingState label={t('manager.submission.sending')} />
        ) : profile.isLoading || session.state === 'loading' || queue.isLoading ? (
          <LoadingState label={t('manager.submission.loading')} />
        ) : profile.isError || queue.isError ? (
          <View style={styles.card}>
            <ApiErrorNotice
              error={profile.isError ? profile.error : queue.error}
              fallback={t('manager.submission.loadError')}
            />
            <PressableFeedback
              accessibilityRole='button'
              onPress={() => void (profile.isError ? profile.refetch() : queue.refetch())}
              style={styles.action}
            >
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </View>
        ) : !item ? (
          <Text accessibilityRole='alert' style={styles.muted}>
            {t('manager.submission.unavailable')}
          </Text>
        ) : (
          <>
            <SpendQueueItem item={item} />
            <PressableFeedback
              accessibilityRole='button'
              style={styles.outline}
              onPress={() =>
                router.push({
                  pathname: '/live-requests/[requestId]',
                  params: { requestId, ...(item.beneficiary ? { source: 'spending' } : {}) }
                })
              }
            >
              <Text style={styles.link}>{t('manager.submission.detailsTitle')}</Text>
            </PressableFeedback>
            {available && (needsPolicy || replyRequired) ? (
              <View style={styles.card}>
                {needsPolicy ? (
                  <TextInput
                    accessibilityLabel={t('manager.submission.reserveReason')}
                    placeholder={t('manager.submission.reserveReason')}
                    style={[styles.input, { minHeight: 44 }]}
                    value={reason}
                    maxLength={500}
                    onChangeText={setReason}
                  />
                ) : null}
                {replyRequired ? (
                  <TextInput
                    accessibilityLabel={t('manager.submission.replyNote')}
                    placeholder={t('manager.submission.replyNote')}
                    style={styles.input}
                    value={note}
                    maxLength={1000}
                    multiline
                    onChangeText={setNote}
                  />
                ) : null}
              </View>
            ) : null}
            {available && needsPolicy ? (
              <View style={styles.card}>
                <Text accessibilityRole='header' style={styles.name}>
                  {t('manager.submission.checklist')}
                </Text>
                {policy.isLoading ? <LoadingState label={t('manager.live.checklistLoading')} /> : null}
                {policy.isError || (!policy.isFetching && questions.length === 0) ? (
                  <>
                    <ApiErrorNotice error={policy.error} fallback={t('manager.live.checklistError')} />
                    <PressableFeedback
                      accessibilityRole='button'
                      onPress={() => void policy.refetch()}
                      style={styles.action}
                    >
                      <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                    </PressableFeedback>
                  </>
                ) : (
                  questions.map((question) => (
                    <ChecklistQuestion
                      key={question.code}
                      answer={answers?.[question.code]}
                      disabled={policy.isFetching}
                      system={question.check === 'SYSTEM'}
                      systemLabel={t('manager.live.systemYes')}
                      text={question.text}
                      yesLabel={t('manager.live.yes')}
                      noLabel={t('manager.live.no')}
                      onAnswer={(answer) => {
                        if (version)
                          setResponse((current) => ({
                            version,
                            answers: {
                              ...(current?.version === version ? current.answers : {}),
                              [question.code]: answer
                            }
                          }))
                      }}
                    />
                  ))
                )}
                {hasNo ? <Text style={styles.error}>{t('manager.submission.noBlocksReserve')}</Text> : null}
              </View>
            ) : null}
          </>
        )}
      </KeyboardAwareScrollView>
      {mutation.isSuccess || mutation.isError || available ? (
        <View style={styles.footer}>
          {mutation.isSuccess || mutation.isError ? (
            <PressableFeedback accessibilityRole='button' onPress={back} style={styles.primary}>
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
              <Text style={styles.primaryText}>
                {t(reserve ? 'manager.submission.reserveTitle' : 'manager.submission.send')}
              </Text>
            </PressableFeedback>
          )}
        </View>
      ) : null}
      <ConfirmationDialog
        visible={!!confirmation}
        title={t(needsPolicy ? 'manager.submission.confirmReserve' : 'manager.submission.confirmTitle')}
        message={
          needsPolicy && item?.overBy
            ? t('manager.submission.confirmReserveAmount', { amount: formatCost(item.overBy, i18n.language) })
            : t('manager.submission.confirmMessage')
        }
        cancelLabel={t('common.cancel')}
        confirmLabel={t('manager.submission.confirm')}
        onCancel={() => setConfirmation(undefined)}
        onConfirm={confirm}
        busy={busy}
        disabled={!confirmReady}
      />
    </SafeAreaView>
  )
}
