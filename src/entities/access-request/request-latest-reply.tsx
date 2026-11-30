import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import type { AccessRequestResponseDtoDataRequestLatestReply } from '@/shared/api/generated/contracts/access-requests'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'

export function RequestLatestReply({ reply }: { reply: AccessRequestResponseDtoDataRequestLatestReply | undefined }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  if (!reply?.note?.trim()) return null
  const timestamp = Date.parse(reply.createdAt)
  const date = Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
    : t('licenses.live.dateUnavailable')
  return (
    <View style={styles.card}>
      <Text accessibilityRole='header' style={styles.heading}>
        {t('requests.live.replyHeading')}
      </Text>
      {reply.kind === 'REQUESTER_RESUBMISSION' || reply.kind === 'HEAD_RESUBMISSION' ? (
        <Text style={styles.muted}>{t(`requests.live.replyKinds.${reply.kind}`)}</Text>
      ) : null}
      <Text style={styles.note}>{reply.note}</Text>
      <Text style={styles.muted}>{t('requests.live.replyAuthorAt', { name: reply.author.name, date })}</Text>
    </View>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 20,
      padding: 18,
      gap: 8
    },
    heading: { color: colors.foreground, fontSize: 16, fontWeight: '700' },
    note: { color: colors.foreground, fontSize: 14, lineHeight: 21 },
    muted: { color: colors.muted, fontSize: 13, lineHeight: 19 }
  })
