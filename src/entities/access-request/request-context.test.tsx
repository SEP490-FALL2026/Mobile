import { render } from '@testing-library/react-native'

import { setAppLanguage } from '@/shared/i18n/i18n'
import { RequestLatestReply, RequestTicketLabel } from './index'

test('renders ticket context in English without a technical identifier', async () => {
  await setAppLanguage('en', false)
  const screen = await render(<RequestTicketLabel ticketRef={{ id: 'hidden-ticket', position: 2, itemCount: 3 }} />)
  screen.getByText('Item 2/3 of ticket')
  expect(screen.queryByText('hidden-ticket')).toBeNull()
})

test('accepts an older backend without ticket and reply fields', async () => {
  const screen = await render(
    <>
      <RequestTicketLabel ticketRef={undefined} />
      <RequestLatestReply reply={undefined} />
    </>
  )
  expect(screen.toJSON()).toBeNull()
})

test('does not render an invalid ticket position or interpret a reply as markup', async () => {
  await setAppLanguage('vi', false)
  const screen = await render(
    <>
      <RequestTicketLabel ticketRef={{ id: 'hidden-ticket', position: 4, itemCount: 3 }} />
      <RequestLatestReply
        reply={{
          kind: 'HEAD_RESUBMISSION',
          note: '<b>Giữ nguyên nội dung ghi chú</b>',
          author: { id: 'hidden-author', name: 'Bình' },
          createdAt: 'invalid-date'
        }}
      />
    </>
  )
  expect(screen.queryByText(/Mục /)).toBeNull()
  screen.getByText('<b>Giữ nguyên nội dung ghi chú</b>')
  screen.getByText(/Bình · Ngày không hợp lệ từ máy chủ/)
  expect(screen.queryByText('hidden-author')).toBeNull()
})
