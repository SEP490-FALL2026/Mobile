import { fireEvent, render } from '@testing-library/react-native'
import { useTranslation } from 'react-i18next'
import { Text } from 'react-native'

import '@/shared/i18n/i18n'

import { NoticeProvider, useNotice } from './notice-provider'

function Trigger() {
  const { t } = useTranslation()
  const show = useNotice()
  return <Text onPress={() => show('Không thể mở mục này')}>{t('navigation.tab.live-inbox')}</Text>
}

test('shows a themed notice and closes it', async () => {
  const screen = await render(
    <NoticeProvider>
      <Trigger />
    </NoticeProvider>
  )
  await fireEvent.press(screen.getByText('Thông báo'))
  await screen.findByText('Không thể mở mục này')
  await fireEvent.press(screen.getByRole('button'))
  expect(screen.queryByText('Không thể mở mục này')).toBeNull()
})
