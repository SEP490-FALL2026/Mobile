import { Feather } from '@expo/vector-icons'
import { createContext, type PropsWithChildren, useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Modal, StyleSheet, Text, View } from 'react-native'

import { useMobileTheme } from '@/shared/theme/theme-provider'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

const NoticeContext = createContext<(message: string) => void>((message) => Alert.alert('Thông báo', message))

export function useNotice() {
  return useContext(NoticeContext)
}

export function NoticeProvider({ children }: PropsWithChildren) {
  const [message, setMessage] = useState<string>()
  const { t } = useTranslation()
  const { colors } = useMobileTheme()
  return (
    <NoticeContext.Provider value={setMessage}>
      {children}
      <Modal
        transparent
        visible={!!message}
        animationType='fade'
        statusBarTranslucent
        onRequestClose={() => setMessage(undefined)}
      >
        <View style={styles.backdrop}>
          <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
              <Feather name='info' size={26} color={colors.primaryInk} />
            </View>
            <Text accessibilityRole='header' style={[styles.title, { color: colors.foreground }]}>
              {t('inbox.title')}
            </Text>
            <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>
            <PressableFeedback
              accessibilityRole='button'
              onPress={() => setMessage(undefined)}
              style={[styles.button, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{t('inbox.live.dismiss')}</Text>
            </PressableFeedback>
          </View>
        </View>
      </Modal>
    </NoticeContext.Provider>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(15, 18, 38, 0.5)'
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 22,
    borderCurve: 'continuous',
    padding: 24,
    alignItems: 'center',
    gap: 12,
    boxShadow: '0 12px 40px rgba(15, 18, 38, 0.25)'
  },
  icon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  message: { fontSize: 15, lineHeight: 23, textAlign: 'center' },
  button: {
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    padding: 10
  },
  buttonText: { fontSize: 15, fontWeight: '700' }
})
