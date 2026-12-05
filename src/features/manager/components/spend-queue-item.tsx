import { Feather } from '@expo/vector-icons'

import { RequestTicketLabel } from '@/entities/access-request'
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
      <Text style={styles.muted}>{t('manager.live.requester', { name: item.requester.fullName })}</Text>
      <RequestTicketLabel ticketRef={item.ticketRef} />
      <Text style={styles.summaryLabel}>
        {formatCost(item.amount, i18n.language) ?? t('manager.live.costUnavailable')}
      </Text>
    </View>
  )
}

export function SpendQueueItem({ item, onOpen }: { item: QueueResponseDtoDataItemsItem; onOpen?: () => void }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const overBy = formatCost(item.overBy, i18n.language)
  const name = item.plan?.applicationName ?? item.softwareName ?? t('manager.submission.unknownApp')
  return (
    <View style={styles.card}>
      {onOpen ? (
        <PressableFeedback
          accessibilityLabel={t('manager.submission.openNamed', { name })}
          accessibilityRole='button'
          onPress={onOpen}
          style={styles.row}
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
      ) : (
        <SpendItemSummary item={item} />
      )}
      {!item.readyToSubmit ? <Text style={styles.muted}>{t('manager.submission.reason.PRICE_MISSING')}</Text> : null}
      {item.budgetOutcome === 'USES_RESERVE' || item.stage === 'RESERVE_CONFIRMATION' ? (
        <Text style={styles.summaryLabel}>{t('manager.submission.reserveNeeded')}</Text>
      ) : null}
      {item.stage === 'BLOCKED' || item.budgetOutcome === 'BLOCKED' ? (
        <Text style={styles.error}>{t('manager.submission.blocked')}</Text>
      ) : null}
      {item.blockedReasons.map((reason) => (
        <Text key={reason} style={styles.error}>
          {t(`manager.submission.reason.${reason}`)}
        </Text>
      ))}
      {overBy ? <Text style={styles.muted}>{t('manager.submission.overBy', { amount: overBy })}</Text> : null}
      {item.replyNoteRequired ? <Text style={styles.muted}>{t('manager.submission.replyRequired')}</Text> : null}
      {item.beneficiary === null ? <Text style={styles.muted}>{t('manager.live.group.note')}</Text> : null}
      {item.overdue ? <Text style={styles.error}>{t('manager.submission.overdue')}</Text> : null}
      {item.reserveDraw ? (
        <Text style={styles.muted}>
          {t('manager.submission.reserveDraw', { amount: formatCost(item.reserveDraw, i18n.language) })}
        </Text>
      ) : null}
      {item.reserveDrawCap ? (
        <Text style={styles.muted}>
          {t('manager.submission.reserveDrawCap', { amount: formatCost(item.reserveDrawCap, i18n.language) })}
        </Text>
      ) : null}
    </View>
  )
}
