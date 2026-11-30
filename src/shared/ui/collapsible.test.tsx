import { fireEvent, render } from '@testing-library/react-native'
import { TextInput } from 'react-native'

import { i18n } from '@/shared/i18n/i18n'

import { Collapsible } from './collapsible'

test('opens content mounted collapsed without waiting for a layout measurement', async () => {
  const label = i18n.t('manager.live.rejectReason')
  const children = <TextInput accessibilityLabel={label} defaultValue='' />
  const screen = await render(<Collapsible expanded={false}>{children}</Collapsible>)
  expect(screen.getByLabelText(label, { includeHiddenElements: true })).not.toBeVisible()
  await screen.rerender(<Collapsible expanded>{children}</Collapsible>)
  expect(screen.getByLabelText(label)).toBeVisible()
  await fireEvent.changeText(screen.getByLabelText(label), 'Review needed')
  await screen.rerender(<Collapsible expanded={false}>{children}</Collapsible>)
  expect(screen.getByLabelText(label, { includeHiddenElements: true })).not.toBeVisible()
  await screen.rerender(<Collapsible expanded>{children}</Collapsible>)
  expect(screen.getByLabelText(label)).toBeVisible()
  expect(screen.getByLabelText(label)).toHaveDisplayValue('Review needed')
})
