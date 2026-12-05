import { Redirect, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useSession } from '@/shared/api/session-context'
import { goBackOr } from '@/shared/lib/go-back-or'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { LoadingState } from '@/shared/ui/loading-state'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { usePolicyAcknowledgement } from '../hooks/use-policy-acknowledgement'

export function PublishedPolicyScreen({ code }: { code: string }) {
  const router = useRouter()
  const session = useSession()
  const { colors } = useMobileTheme()
  const { t, i18n } = useTranslation()
  const { policy } = usePolicyAcknowledgement(code)
  const data = policy.data
  const prose = { color: colors.foreground }

  if (session.state === 'anonymous') return <Redirect href='/' />
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/live-inbox')} />
        {policy.isError ? (
          <>
            <ApiErrorNotice error={policy.error} fallback={t('policy.loadError')} />
            <PressableFeedback accessibilityRole='button' style={styles.action} onPress={() => void policy.refetch()}>
              <Text style={prose}>{t('account.retry')}</Text>
            </PressableFeedback>
          </>
        ) : !data ? (
          <LoadingState label={t('policy.loading')} />
        ) : (
          <>
            <Text accessibilityRole='header' style={[styles.heading, prose]}>
              {data.title}
            </Text>
            <Text style={prose}>
              {t('policy.version', { version: new Intl.NumberFormat(i18n.language).format(data.versionNumber) })}
            </Text>
            {data.changeNote ? <Text style={prose}>{data.changeNote}</Text> : null}
            {data.content.sections.map(({ heading, body }, index) => (
              <View key={`${index}-${heading}`} style={styles.section}>
                <Text accessibilityRole='header' style={[styles.heading, prose]}>
                  {heading}
                </Text>
                <Text style={prose}>{body}</Text>
              </View>
            ))}
            {data.content.steps.map((step) => (
              <View key={step.code} style={styles.section}>
                <Text accessibilityRole='header' style={[styles.heading, prose]}>
                  {step.title}
                </Text>
                {step.checklist.map((item) => (
                  <Text key={item.code} style={prose}>
                    {item.text}
                  </Text>
                ))}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 14 },
  section: { gap: 8 },
  heading: { fontSize: 17, fontWeight: '700' },
  action: { minHeight: 44, justifyContent: 'center' }
})
