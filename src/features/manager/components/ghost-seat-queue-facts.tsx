import { useTranslation } from 'react-i18next'
import { Text } from 'react-native'

import type { QueuePageResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/ghost-seats'
import { useMobileTheme } from '@/shared/theme/theme-provider'

import { formatGhostDate } from '../model/ghost-seat.model'
import { createNeedApprovalStyles } from './need-approval-styles'

export function GhostSeatQueueFacts({ item }: { item: QueuePageResponseDtoDataItemsItem }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createNeedApprovalStyles(colors)
  const due = formatGhostDate(item.decisionDueOn, i18n.language)
  const previousDate = formatGhostDate(item.previousDecision?.decidedOn, i18n.language)
  return (
    <>
      <Text style={styles.muted}>{t(`manager.ghost.group.${item.group}`)}</Text>
      {item.tier ? <Text style={styles.muted}>{t(`manager.ghost.tier.${item.tier}`)}</Text> : null}
      {item.selfSeat ? <Text style={styles.summaryLabel}>{t('manager.ghost.selfSeat')}</Text> : null}
      {due ? <Text style={styles.muted}>{t('manager.live.due', { date: due })}</Text> : null}
      {item.overdue ? <Text style={styles.error}>{t('manager.ghost.overdue')}</Text> : null}
      {item.state === 'RETURNED_TO_HEAD' ? (
        <Text style={styles.summaryLabel}>{t('manager.ghost.returned')}</Text>
      ) : null}
      {item.returnReason ? (
        <Text style={styles.muted}>{t('manager.ghost.returnReason', { reason: item.returnReason })}</Text>
      ) : null}
      {item.previousDecision && previousDate ? (
        <>
          <Text style={styles.muted}>
            {t('manager.ghost.previous', {
              choice: t(`manager.ghost.choice.${item.previousDecision.choice}`),
              date: previousDate
            })}
          </Text>
          <Text style={styles.muted}>{item.previousDecision.reason}</Text>
        </>
      ) : null}
    </>
  )
}
