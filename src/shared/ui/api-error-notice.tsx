import { useTranslation } from 'react-i18next'
import { type StyleProp, StyleSheet, Text, type TextProps, type TextStyle, View, type ViewStyle } from 'react-native'

import { apiErrorMessage } from '@/shared/api/api-message'
import { useMobileTheme } from '@/shared/theme/theme-provider'

import { ErrorReference } from './error-reference'

interface ApiErrorNoticeProps {
  error: unknown
  fallback: string
  style?: StyleProp<TextStyle>
  containerStyle?: StyleProp<ViewStyle>
  liveRegion?: TextProps['accessibilityLiveRegion']
}

export function ApiErrorNotice({ error, fallback, style, containerStyle, liveRegion }: ApiErrorNoticeProps) {
  // Re-evaluate the response language when the user changes the app language.
  useTranslation()
  const { colors } = useMobileTheme()
  return (
    <View style={containerStyle}>
      <Text
        accessibilityRole='alert'
        accessibilityLiveRegion={liveRegion}
        style={[styles.text, { color: colors.danger }, style]}
      >
        {apiErrorMessage(error, fallback)}
      </Text>
      <ErrorReference error={error} />
    </View>
  )
}

const styles = StyleSheet.create({ text: { fontSize: 14, lineHeight: 20 } })
