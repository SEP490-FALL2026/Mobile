import { Feather } from '@expo/vector-icons'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'

import { PressableFeedback } from './pressable-feedback'

interface ConfirmationDialogProps {
  visible: boolean
  title: string
  message: string
  cancelLabel: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  busy?: boolean
  disabled?: boolean
  destructive?: boolean
}

export function ConfirmationDialog({
  visible,
  title,
  message,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  busy = false,
  disabled = false,
  destructive = false
}: ConfirmationDialogProps) {
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  if (!visible) return null
  const close = () => {
    if (!busy) onCancel()
  }
  return (
    <Modal animationType='fade' onRequestClose={close} statusBarTranslucent transparent visible>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <ScrollView contentContainerStyle={styles.content} style={styles.scroll} bounces={false}>
            <View
              style={[styles.icon, { backgroundColor: destructive ? colors.dangerBackground : colors.primarySoft }]}
            >
              <Feather
                accessibilityElementsHidden
                importantForAccessibility='no'
                name='alert-circle'
                size={26}
                color={destructive ? colors.danger : colors.primaryInk}
              />
            </View>
            <Text accessibilityRole='header' style={styles.title}>
              {title}
            </Text>
            <Text style={styles.message}>{message}</Text>
            <View style={styles.actions}>
              <PressableFeedback
                accessibilityRole='button'
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={close}
                style={[styles.cancel, busy && styles.disabled]}
              >
                <Text style={styles.cancelText}>{cancelLabel}</Text>
              </PressableFeedback>
              <PressableFeedback
                accessibilityRole='button'
                accessibilityState={{ disabled: busy || disabled, busy }}
                disabled={busy || disabled}
                onPress={onConfirm}
                style={[
                  styles.confirm,
                  { backgroundColor: destructive ? colors.danger : colors.primary },
                  (busy || disabled) && styles.disabled
                ]}
              >
                <Text style={[styles.confirmText, { color: destructive ? colors.onDanger : colors.onPrimary }]}>
                  {confirmLabel}
                </Text>
              </PressableFeedback>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    scroll: { flexGrow: 0 },
    backdrop: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 24,
      backgroundColor: 'rgba(15, 18, 38, 0.5)'
    },
    dialog: {
      backgroundColor: colors.surface,
      borderCurve: 'continuous',
      borderRadius: 22,
      maxWidth: 400,
      width: '100%',
      maxHeight: '90%',
      boxShadow: '0 12px 40px rgba(15, 18, 38, 0.25)'
    },
    content: { padding: 22, gap: 10, alignItems: 'center' },
    icon: { borderRadius: 28, height: 56, width: 56, alignItems: 'center', justifyContent: 'center' },
    title: { color: colors.foreground, fontSize: 18, fontWeight: '800', textAlign: 'center' },
    message: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
    actions: { alignSelf: 'stretch', flexDirection: 'row', gap: 10, marginTop: 8 },
    cancel: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 10
    },
    cancelText: { color: colors.foreground, fontSize: 15, fontWeight: '700', textAlign: 'center' },
    confirm: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, padding: 10 },
    confirmText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
    disabled: { opacity: 0.5 }
  })
