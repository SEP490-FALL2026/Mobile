import { useTranslation } from 'react-i18next'
import { Text } from 'react-native'

import type { AccessRequestResponseDtoDataRequestTicketRef } from '@/shared/api/generated/contracts/access-requests'
import { useMobileTheme } from '@/shared/theme/theme-provider'

export function RequestTicketLabel({
  ticketRef
}: {
  ticketRef: AccessRequestResponseDtoDataRequestTicketRef | undefined
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  if (
    !ticketRef ||
    !Number.isSafeInteger(ticketRef.position) ||
    !Number.isSafeInteger(ticketRef.itemCount) ||
    ticketRef.position < 1 ||
    ticketRef.position > ticketRef.itemCount ||
    ticketRef.itemCount > 6
  )
    return null
  const number = new Intl.NumberFormat(i18n.language)
  return (
    <Text style={{ color: colors.primaryInk, fontSize: 13, fontWeight: '600' }}>
      {t('requests.live.ticketItem', {
        position: number.format(ticketRef.position),
        total: number.format(ticketRef.itemCount)
      })}
    </Text>
  )
}
