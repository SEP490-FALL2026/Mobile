import { usePreventRemove } from '@react-navigation/native'
import { Redirect, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import type {
  QueueResponseDtoDataItemsItem,
  SubmitBatchBodyDtoChecklist
} from '@/shared/api/generated/contracts/spend-submission'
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
import { SpendItemSummary } from '../components/spend-queue-item'
import { type SpendAction, useReservePolicy, useSpendQueue, useSpendSubmission } from '../hooks/use-spend-submission'
import { policyVersionChanged } from '../model/need-decision.model'
import { canConfirmSpendReserve, canSubmitSpendItem } from '../model/spend-submission.model'

export function SpendSubmissionReviewScreen({
  requestIds,
  page,
  reserve
}: {
  requestIds: string[]
  page: number
  reserve: boolean
}) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const manager = profile.data?.roles.length === 1 && profile.data.roles[0] === 'MANAGER'
  const permitted = manager && !!profile.data?.managerScope && !profile.isError
  const queue = useSpendQueue(page, permitted, true)
  const items = queue.data?.items.filter((item) => requestIds.includes(item.requestId)) ?? []
  const available =
    permitted &&
    !queue.isError &&
    items.length === requestIds.length &&
    items.every(reserve ? canConfirmSpendReserve : canSubmitSpendItem)
  const reserveItems = items.filter((item) => reserve || item.budgetOutcome === 'USES_RESERVE')
  const replyItems = items.filter((item) => item.replyNoteRequired)
  const needsPolicy = reserveItems.length > 0
  const policy = useReservePolicy(available && needsPolicy)
  const mutation = useSpendSubmission()
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [response, setResponse] = useState<{ version: string; answers: Record<string, 'YES' | 'NO'> }>()
  const [confirmation, setConfirmation] = useState<{ action: SpendAction; revision: string }>()
  const sentItems = useRef<QueueResponseDtoDataItemsItem[]>([])
  const sending = useRef(false)
  const busy = mutation.isPending
  usePreventRemove(busy, () => undefined)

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
  const reserveConfirmations = reserveItems.map(({ requestId }) => ({
    requestId,
    reason: reasons[requestId]?.trim() ?? ''
  }))
  const replyNotes = replyItems.map(({ requestId }) => ({ requestId, note: notes[requestId]?.trim() ?? '' }))
  const ready =
    available &&
    !queue.isFetching &&
    (!needsPolicy || !!checklist) &&
    reserveConfirmations.every(({ reason }) => reason.length > 0 && !/[\r\n]/.test(reason)) &&
    replyNotes.every(({ note }) => note.length > 0)
  const formLocked = busy || mutation.isError || mutation.isSuccess
  const revision = JSON.stringify(
    items.map(({ requestId, updatedAt, stage, budgetOutcome, replyNoteRequired }) => [
      requestId,
      updatedAt,
      stage,
      budgetOutcome,
      replyNoteRequired
    ])
  )
  const confirmReady =
    ready &&
    confirmation?.revision === revision &&
    confirmation.action.body.checklist?.policyVersionId === checklist?.policyVersionId

  function prepare() {
    if (!ready || formLocked || sending.current || confirmation) return
    if (reserve) {
      const item = reserveConfirmations[0]
      if (!item || !checklist) return
      setConfirmation({
        revision,
        action: { kind: 'reserve', id: item.requestId, body: { reason: item.reason, checklist } }
      })
      return
    }
    setConfirmation({
      revision,
      action: {
        kind: 'batch',
        body: {
          requestIds,
          ...(checklist ? { reserveConfirmations, checklist } : {}),
          ...(replyNotes.length ? { replyNotes } : {})
        }
      }
    })
  }

  function confirm() {
    if (!confirmation || !confirmReady || sending.current || formLocked) return
    sending.current = true
    sentItems.current = items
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
          mutation.data.map((result) => {
            const item = sentItems.current.find((candidate) => candidate.requestId === result.requestId)
            return (
              <View key={result.requestId} style={styles.card}>
                {item ? <SpendItemSummary item={item} /> : null}
                <Text style={result.outcome === 'SENT_TO_APPROVER' ? styles.success : styles.summaryLabel}>
                  {t(`manager.submission.outcome.${result.outcome}`)}
                </Text>
                {result.reasons.map((reason) => (
                  <Text key={reason} style={styles.error}>
                    {t(`manager.submission.reason.${reason}`)}
                  </Text>
                ))}
              </View>
            )
          })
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
        ) : !available ? (
          <Text accessibilityRole='alert' style={styles.muted}>
            {t('manager.submission.unavailable')}
          </Text>
        ) : (
          <>
            {items.map((item) => {
              const id = item.requestId
              return (
                <View key={id} style={styles.card}>
                  <SpendItemSummary item={item} />
                  {reserveItems.includes(item) ? (
                    <>
                      <Text style={styles.label}>{t('manager.submission.reserveReason')}</Text>
                      <TextInput
                        accessibilityLabel={t('manager.submission.reserveReason')}
                        style={[styles.input, { minHeight: 44 }]}
                        value={reasons[id] ?? ''}
                        maxLength={500}
                        onChangeText={(reason) => setReasons((current) => ({ ...current, [id]: reason }))}
                      />
                    </>
                  ) : null}
                  {item.replyNoteRequired ? (
                    <>
                      <Text style={styles.label}>{t('manager.submission.replyNote')}</Text>
                      <TextInput
                        accessibilityLabel={t('manager.submission.replyNote')}
                        style={styles.input}
                        value={notes[id] ?? ''}
                        maxLength={1000}
                        multiline
                        onChangeText={(note) => setNotes((current) => ({ ...current, [id]: note }))}
                      />
                    </>
                  ) : null}
                </View>
              )
            })}
            {needsPolicy ? (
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
        title={t(reserve ? 'manager.submission.confirmReserve' : 'manager.submission.confirmTitle')}
        message={t('manager.submission.confirmMessage', { count: requestIds.length })}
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
