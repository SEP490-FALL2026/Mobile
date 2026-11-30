import { fireEvent, render } from '@testing-library/react-native'
import { i18n, setAppLanguage } from '@/shared/i18n/i18n'

import { ConfirmationDialog } from './confirmation-dialog'

beforeEach(async () => setAppLanguage('en', false))

test('lets Android back cancel the dialog before sending', async () => {
  const cancel = jest.fn()
  const confirm = jest.fn()
  const screen = await render(
    <ConfirmationDialog
      visible
      title={i18n.t('manager.live.confirmApprove')}
      message={i18n.t('common.confirmation.decisionMessage')}
      cancelLabel={i18n.t('common.confirmation.review')}
      confirmLabel={i18n.t('common.confirmation.send')}
      onCancel={cancel}
      onConfirm={confirm}
    />
  )
  await fireEvent(screen.getByText(i18n.t('manager.live.confirmApprove')), 'requestClose')
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(confirm).not.toHaveBeenCalled()
})

test('blocks cancellation and repeated sending while a decision is in flight', async () => {
  const cancel = jest.fn()
  const confirm = jest.fn()
  const screen = await render(
    <ConfirmationDialog
      visible
      busy
      title={i18n.t('manager.live.confirmApprove')}
      message={i18n.t('common.confirmation.decisionMessage')}
      cancelLabel={i18n.t('common.confirmation.review')}
      confirmLabel={i18n.t('common.confirmation.send')}
      onCancel={cancel}
      onConfirm={confirm}
    />
  )
  expect(screen.getByRole('button', { name: 'Review again' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeDisabled()
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm and send' }))
  await fireEvent(screen.getByText(i18n.t('manager.live.confirmApprove')), 'requestClose')
  expect(cancel).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})
