import { Feather } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import { apiErrorInfo } from '@/shared/api/api-error'
import { apiErrorMessage, apiSuccessMessage } from '@/shared/api/api-message'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ConfirmationDialog } from '@/shared/ui/confirmation-dialog'
import { ErrorReference } from '@/shared/ui/error-reference'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import type { RequestWithdrawFlow } from '../hooks/use-request-withdraw'
import { LiveRequestStatus } from './live-request-status'

// "Withdraw" action for the top-right corner of the request detail.
export function RequestWithdrawButton({ flow }: { flow: RequestWithdrawFlow }) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  return (
    <PressableFeedback
      accessibilityLabel={t('requests.createLive.withdraw')}
      accessibilityRole='button'
      accessibilityState={{ disabled: flow.inFlight }}
      disabled={flow.inFlight}
      hitSlop={6}
      onPress={flow.open}
      style={[styles.trigger, flow.inFlight && styles.disabled]}
    >
      <Feather
        accessibilityElementsHidden
        color={colors.danger}
        importantForAccessibility='no'
        name='corner-up-left'
        size={16}
      />
      <Text style={styles.triggerText}>{t('requests.createLive.withdraw')}</Text>
    </PressableFeedback>
  )
}

// Confirmation popup: nothing is sent until the user confirms.
export function RequestWithdrawDialog({ flow, available }: { flow: RequestWithdrawFlow; available: boolean }) {
  const { t } = useTranslation()
  return (
    <ConfirmationDialog
      visible={flow.confirming}
      title={t('requests.createLive.confirmWithdraw')}
      message={t('requests.createLive.withdrawNote')}
      cancelLabel={t('requests.cancel')}
      confirmLabel={t('requests.createLive.withdrawAction')}
      onCancel={flow.close}
      onConfirm={() => {
        if (available && !flow.inFlight) flow.confirm()
      }}
      busy={flow.inFlight}
      disabled={!available}
      destructive
    />
  )
}

// Outcome of the last withdrawal attempt, shown in the body of the detail.
export function RequestWithdrawResult({ flow }: { flow: RequestWithdrawFlow }) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  const { withdrawal } = flow
  if (!withdrawal.isError && !withdrawal.isSuccess) return null
  return (
    <View style={styles.card}>
      {withdrawal.isError ? (
        <>
          <Text accessibilityRole='alert' style={styles.error}>
            {apiErrorMessage(
              withdrawal.error,
              t(
                apiErrorInfo(withdrawal.error).code === 'ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION'
                  ? 'requests.createLive.withdrawAfterDecision'
                  : 'requests.createLive.withdrawError'
              )
            )}
          </Text>
          <ErrorReference error={withdrawal.error} />
        </>
      ) : null}
      {withdrawal.isSuccess ? (
        <View accessibilityRole='summary' style={styles.result}>
          <Text style={styles.muted}>
            {apiSuccessMessage(withdrawal.data, t('requests.createLive.withdrawSuccess'))}
          </Text>
          <Text style={styles.muted}>{t('requests.createLive.withdrawResultState')}</Text>
          <LiveRequestStatus state={withdrawal.data.state} />
        </View>
      ) : null}
    </View>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    trigger: {
      alignItems: 'center',
      borderColor: colors.danger,
      borderCurve: 'continuous',
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 12
    },
    triggerText: { color: colors.danger, fontSize: 14, fontWeight: '700' },
    disabled: { opacity: 0.5 },
    card: {
      backgroundColor: colors.white,
      borderColor: colors.border,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 20,
      padding: 18,
      gap: 8
    },
    result: { gap: 6 },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
    error: { color: colors.danger, fontSize: 13 }
  })
