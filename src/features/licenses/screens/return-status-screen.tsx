import { Redirect, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useSession } from '@/shared/api/session-context'
import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { useReturnStatus } from '../hooks/use-software-actions'
import { softwareActionStyles } from './software-action-styles'

export function ReturnStatusScreen({ returnRequestId }: { returnRequestId: string }) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = softwareActionStyles(colors)
  const router = useRouter()
  const session = useSession()
  const status = useReturnStatus(returnRequestId)
  if (session.state === 'anonymous') return <Redirect href='/' />
  const record = status.isError ? undefined : status.data
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/my-software')} />
        <Text accessibilityRole='header' style={styles.title}>
          {t('licenses.live.actions.returnStatus')}
        </Text>
        {status.isLoading || session.state === 'loading' ? (
          <Text accessibilityRole='progressbar' style={styles.text}>
            {t('licenses.live.loading')}
          </Text>
        ) : null}
        {status.isError ? (
          <>
            <ApiErrorNotice error={status.error} fallback={t('licenses.live.error')} style={styles.error} />
            <PressableFeedback accessibilityRole='button' onPress={() => void status.refetch()} style={styles.link}>
              <Text style={styles.linkText}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : null}
        {record ? (
          <View style={styles.card}>
            <Text style={styles.heading}>{record.plan.applicationName}</Text>
            <Text style={styles.text}>{t('licenses.live.plan', { plan: record.plan.planName })}</Text>
            <Text style={styles.heading}>{t(`licenses.live.actions.state.${record.state}`)}</Text>
            <Text style={styles.text}>{t(`licenses.live.actions.source.${record.source}`)}</Text>
            <Text style={styles.text}>{t('licenses.live.actions.who', { name: record.holder.fullName })}</Text>
            <Text style={styles.text}>{t('licenses.live.actions.by', { name: record.requestedBy.fullName })}</Text>
            <Text style={styles.text}>{t('licenses.live.actions.department', { name: record.department.name })}</Text>
            <Text style={styles.text}>{record.reason}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}
