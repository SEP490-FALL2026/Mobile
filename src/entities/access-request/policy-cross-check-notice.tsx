import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, TextInput, View } from 'react-native'

import { useMobileTheme } from '@/shared/theme/theme-provider'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import type { PolicyConfirmation, PolicyMismatch } from './policy-cross-check'

export function PolicyCrossCheckNotice({
  mismatch,
  beneficiaryName,
  onConfirm,
  onReview
}: {
  mismatch: PolicyMismatch
  beneficiaryName?: string
  onConfirm: (confirmation: PolicyConfirmation) => void
  onReview: () => void
}) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const [checked, setChecked] = useState(false)
  const [note, setNote] = useState('')
  const sent = useRef(false)
  const holdings = t('common.policyCrossCheck.holdings', {
    name: beneficiaryName ?? t('common.policyCrossCheck.beneficiary'),
    plans: mismatch.plans.join(', ') || t('common.policyCrossCheck.undisclosedPlan')
  })
  return (
    <View style={styles.content}>
      <Text accessibilityRole='alert' style={{ color: colors.foreground }}>
        {t('common.policyCrossCheck.message')}
      </Text>
      <Text style={{ color: colors.foreground }}>
        {mismatch.groupName
          ? t('common.policyCrossCheck.withGroup', { holdings, groupName: mismatch.groupName })
          : holdings}
      </Text>
      <PressableFeedback
        accessibilityRole='checkbox'
        accessibilityState={{ checked }}
        onPress={() => setChecked((value) => !value)}
        style={styles.control}
      >
        <Text style={{ color: colors.primaryInk }}>
          {t(checked ? 'common.policyCrossCheck.acknowledged' : 'common.policyCrossCheck.acknowledge')}
        </Text>
      </PressableFeedback>
      <TextInput
        accessibilityLabel={t('common.policyCrossCheck.note')}
        placeholder={t('common.policyCrossCheck.note')}
        placeholderTextColor={colors.muted}
        maxLength={500}
        value={note}
        onChangeText={setNote}
        style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
      />
      <PressableFeedback
        accessibilityRole='button'
        accessibilityState={{ disabled: !checked }}
        disabled={!checked}
        onPress={() => {
          if (!checked || sent.current) return
          sent.current = true
          onConfirm({ ...mismatch.confirmation, ...(note.trim() ? { note: note.trim() } : {}) })
        }}
        style={[styles.control, { backgroundColor: colors.primary, opacity: checked ? 1 : 0.5 }]}
      >
        <Text style={{ color: colors.onPrimary }}>{t('common.policyCrossCheck.submit')}</Text>
      </PressableFeedback>
      <PressableFeedback
        accessibilityRole='button'
        onPress={() => {
          if (!sent.current) onReview()
        }}
        style={styles.control}
      >
        <Text style={{ color: colors.primaryInk }}>{t('common.confirmation.review')}</Text>
      </PressableFeedback>
    </View>
  )
}

const styles = StyleSheet.create({
  content: { gap: 8 },
  control: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 }
})
