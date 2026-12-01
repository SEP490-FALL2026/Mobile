import { NoticeProvider } from '@/shared/ui/notice-provider'
import { createContext, type PropsWithChildren, useContext, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { useSession } from '@/shared/api/session-context'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'

const NotificationReadErrorContext = createContext<((error?: unknown) => void) | undefined>(undefined)

export function useNotificationReadError() {
  const showError = useContext(NotificationReadErrorContext)
  if (!showError) throw new Error('NotificationReadErrorProvider is missing')
  return showError
}

export function NotificationReadErrorProvider({ children }: PropsWithChildren) {
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  const session = useSession()
  const [notice, setNotice] = useState<{ error: unknown }>()
  const styles = createStyles(colors)

  useEffect(() => {
    if (session.state !== 'authenticated') setNotice(undefined)
  }, [session.state])

  return (
    <NotificationReadErrorContext.Provider value={(error) => setNotice({ error })}>
      <NoticeProvider>
        <View style={styles.root}>
          {children}
          {notice ? (
            <SafeAreaView edges={['top']} style={styles.overlay}>
              <View style={styles.notice}>
                <ApiErrorNotice
                  error={notice.error}
                  fallback={t('inbox.live.writeError')}
                  style={styles.message}
                  containerStyle={styles.messageGroup}
                  liveRegion='assertive'
                />
                <PressableFeedback
                  accessibilityRole='button'
                  onPress={() => setNotice(undefined)}
                  style={styles.dismiss}
                >
                  <Text style={styles.dismissText}>{t('inbox.live.dismiss')}</Text>
                </PressableFeedback>
              </View>
            </SafeAreaView>
          ) : null}
        </View>
      </NoticeProvider>
    </NotificationReadErrorContext.Provider>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    root: { flex: 1 },
    overlay: { position: 'absolute', top: 0, left: 0, right: 0 },
    notice: {
      backgroundColor: colors.surface,
      borderColor: colors.danger,
      borderWidth: 1,
      borderCurve: 'continuous',
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 8,
      marginHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12
    },
    messageGroup: { flex: 1 },
    message: { color: colors.danger, fontSize: 14, lineHeight: 20 },
    dismiss: { minHeight: 44, justifyContent: 'center' },
    dismissText: { color: colors.primaryInk, fontWeight: '700' }
  })
