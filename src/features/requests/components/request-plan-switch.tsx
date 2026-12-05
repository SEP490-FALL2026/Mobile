import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import type { PreviewResponseDtoDataPreviewOtherPlansHeldItem } from '@/shared/api/generated/contracts/access-requests'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { formatRequestDate, formatRequestMoney } from '../model/request-display'

export type SwitchSource = Pick<
  PreviewResponseDtoDataPreviewOtherPlansHeldItem,
  'assignmentId' | 'planName' | 'monthlyPrice' | 'paidThroughOn' | 'revocationUnderWay'
>

export function RequestPlanSwitch({
  plans,
  selectedId,
  checkedId,
  disabled,
  onSelect,
  onReview
}: {
  plans: SwitchSource[]
  selectedId?: string
  checkedId?: string
  disabled: boolean
  onSelect: (id: string) => void
  onReview: (id: string) => void
}) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  const selected = plans.find((plan) => plan.assignmentId === selectedId)
  return (
    <View style={styles.card}>
      <Text accessibilityRole='header' style={styles.title}>
        {t('requests.planSwitch.heading')}
      </Text>
      {plans.length > 1 ? <Text style={styles.text}>{t('requests.planSwitch.choose')}</Text> : null}
      {plans.map((plan) => {
        const checked = plan.assignmentId === selectedId
        return (
          <PressableFeedback
            accessibilityRole='radio'
            accessibilityState={{ checked, disabled: disabled || plan.revocationUnderWay }}
            key={plan.assignmentId}
            disabled={disabled || plan.revocationUnderWay}
            onPress={() => onSelect(plan.assignmentId)}
            style={[styles.choice, checked && styles.selected]}
          >
            <Text style={styles.title}>{plan.planName}</Text>
            <PlanSwitchPrice price={plan.monthlyPrice} paidThroughOn={plan.paidThroughOn} />
            {plan.revocationUnderWay ? <Text style={styles.text}>{t('requests.planSwitch.unavailable')}</Text> : null}
          </PressableFeedback>
        )
      })}
      {selected && !selected.revocationUnderWay ? (
        <>
          <Text style={styles.text}>{t('requests.planSwitch.warning', { plan: selected.planName })}</Text>
          {selected.assignmentId !== checkedId ? (
            <PressableFeedback
              accessibilityRole='button'
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => onReview(selected.assignmentId)}
              style={styles.action}
            >
              <Text style={styles.link}>{t('requests.planSwitch.confirm')}</Text>
            </PressableFeedback>
          ) : null}
        </>
      ) : null}
    </View>
  )
}

export function PlanSwitchPrice({
  price,
  paidThroughOn
}: {
  price: SwitchSource['monthlyPrice']
  paidThroughOn: string | null
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  return (
    <>
      {price ? (
        <Text style={styles.text}>
          {t('requests.planSwitch.monthly', {
            amount: formatRequestMoney(price, i18n.language, t('requests.createLive.reviewDetails.amountUnavailable'))
          })}
        </Text>
      ) : null}
      {paidThroughOn ? (
        <Text style={styles.text}>
          {t('requests.planSwitch.paidThrough', {
            date: formatRequestDate(paidThroughOn, i18n.language, t('licenses.live.dateUnavailable'))
          })}
        </Text>
      ) : null}
    </>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    card: { backgroundColor: colors.primarySoft, padding: 12, borderRadius: 12, gap: 8 },
    choice: { padding: 10, minHeight: 44, borderRadius: 10, borderColor: colors.border, borderWidth: 1, gap: 3 },
    selected: { borderColor: colors.primaryInk, borderWidth: 2 },
    title: { color: colors.foreground, fontWeight: '700', fontSize: 14 },
    text: { color: colors.foreground, fontSize: 13, lineHeight: 20 },
    action: { minHeight: 44, justifyContent: 'center' },
    link: { color: colors.primaryInk, fontWeight: '700' }
  })
