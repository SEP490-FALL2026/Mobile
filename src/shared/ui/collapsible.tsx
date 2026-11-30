import { type PropsWithChildren } from 'react'
import { StyleSheet, View } from 'react-native'

interface CollapsibleProps {
  expanded: boolean
}

// Native layout determines the open height. Keep children mounted to preserve their state.
export function Collapsible({ expanded, children }: PropsWithChildren<CollapsibleProps>) {
  return (
    <View
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      pointerEvents={expanded ? 'auto' : 'none'}
      style={expanded ? styles.open : styles.closed}
    >
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  open: { display: 'flex' },
  closed: { display: 'none' }
})
