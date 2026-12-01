import { Feather } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { Text, View } from 'react-native'

import type { QueueResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/spend-submission'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { formatCost } from '../model/need-decision.model'
import { createNeedApprovalStyles } from './need-approval-styles'

export function SpendItemSummary({ item }: { item: QueueResponseDtoDataItemsItem }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  return (
    <View style={styles.headingCopy}>
      <Text style={styles.name}>
        {item.plan?.applicationName ?? item.softwareName ?? t('manager.submission.unknownApp')}
      </Text>
      {item.plan?.planName ? <Text style={styles.muted}>{item.plan.planName}</Text> : null}
      <Text style={styles.muted}>
        {item.beneficiary?.fullName ?? t('manager.submission.group', { count: item.lineCount })}
      </Text>
      <Text style={styles.summaryLabel}>
        {formatCost(item.amount, i18n.language) ?? t('manager.live.costUnavailable')}
      </Text>
    </View>
  )
}

export function SpendQueueItem({
  item,
  checked,
  disabled,
  onToggle,
  onOpen,
  onReserve
}: {
  item: QueueResponseDtoDataItemsItem
  checked: boolean
  disabled: boolean
  onToggle: () => void
  onOpen: () => void
  onReserve?: () => void
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const overBy = formatCost(item.overBy, i18n.language)
  const name = item.plan?.applicationName ?? item.softwareName ?? t('manager.submission.unknownApp')
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <PressableFeedback
          accessibilityLabel={t('manager.submission.selectNamed', { name })}
          accessibilityRole='checkbox'
          accessibilityState={{ checked, disabled }}
          disabled={disabled}
          onPress={onToggle}
          style={styles.icon}
        >
          <Feather
            name={checked ? 'check-square' : 'square'}
            size={22}
            color={disabled ? colors.muted : colors.primaryInk}
            accessibilityElementsHidden
            importantForAccessibility='no'
          />
        </PressableFeedback>
        <PressableFeedback
          accessibilityLabel={t('manager.submission.openNamed', { name })}
          accessibilityRole='button'
          onPress={onOpen}
          style={[styles.row, styles.screen]}
        >
          <SpendItemSummary item={item} />
          <Feather
            accessibilityElementsHidden
            importantForAccessibility='no'
            color={colors.muted}
            name='chevron-right'
            size={20}
          />
        </PressableFeedback>
      </View>
      {!item.readyToSubmit ? <Text style={styles.muted}>{t('manager.submission.reason.PRICE_MISSING')}</Text> : null}
      {item.budgetOutcome === 'USES_RESERVE' || item.stage === 'RESERVE_CONFIRMATION' ? (
        <Text style={styles.summaryLabel}>{t('manager.submission.reserveNeeded')}</Text>
      ) : null}
      {item.budgetOutcome === 'BLOCKED' ? <Text style={styles.error}>{t('manager.submission.blocked')}</Text> : null}
      {item.blockedReasons.map((reason) => (
        <Text key={reason} style={styles.error}>
          {t(`manager.submission.reason.${reason}`)}
        </Text>
      ))}
      {overBy ? <Text style={styles.muted}>{t('manager.submission.overBy', { amount: overBy })}</Text> : null}
      {item.replyNoteRequired ? <Text style={styles.muted}>{t('manager.submission.replyRequired')}</Text> : null}
      {onReserve ? (
        <PressableFeedback accessibilityRole='button' onPress={onReserve} style={styles.outline}>
          <Text style={styles.link}>{t('manager.submission.reserveTitle')}</Text>
        </PressableFeedback>
      ) : null}
    </View>
  )
}
