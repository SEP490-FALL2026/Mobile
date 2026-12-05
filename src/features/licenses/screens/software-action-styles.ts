import { StyleSheet } from 'react-native'

import type { MobileColors } from '@/shared/theme/colors'

export function softwareActionStyles(colors: MobileColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background, experimental_backgroundImage: colors.backgroundGradient },
    content: { padding: 20, gap: 16, paddingBottom: 30 },
    title: { color: colors.foreground, fontSize: 24, fontWeight: '700' },
    heading: { color: colors.foreground, fontSize: 16, fontWeight: '700' },
    text: { color: colors.foreground, fontSize: 14, lineHeight: 21 },
    error: { color: colors.danger, fontSize: 14, lineHeight: 21 },
    card: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, gap: 10 },
    input: {
      minHeight: 44,
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      color: colors.foreground
    },
    reason: { minHeight: 90, textAlignVertical: 'top' },
    switch: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    linkText: { color: colors.primaryInk, fontWeight: '700' },
    button: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primary
    },
    buttonText: { color: colors.onPrimary, fontWeight: '700' },
    disabled: { opacity: 0.5 }
  })
}
