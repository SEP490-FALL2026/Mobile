import { render } from '@testing-library/react-native'

import { ApiHttpError } from '@/shared/api/http-client'
import { i18n, setAppLanguage } from '@/shared/i18n/i18n'

import { ApiErrorNotice } from './api-error-notice'

test.each([
  ['vi', 'vi', 'AUTHORIZATION.FORBIDDEN', true],
  ['en', 'en', 'AUTHORIZATION.FORBIDDEN', true],
  ['vi', undefined, 'AUTHORIZATION.FORBIDDEN', false],
  ['vi', 'en', 'AUTHORIZATION.FORBIDDEN', false],
  ['vi', 'vi', 'INTERNAL_SERVER_ERROR', false]
] as const)(
  'selects safe API error copy for app %s and response %s (%s)',
  async (language, responseLanguage, code, translated) => {
    await setAppLanguage(language, false)
    const message = language === 'en' ? 'You cannot view this item.' : 'Bạn không có quyền xem mục này.'
    const error = new ApiHttpError(
      403,
      { error: { code, message, requestId: 'support-reference' } },
      new Headers(responseLanguage ? { 'Content-Language': responseLanguage } : {})
    )
    const fallback = i18n.t('account.error')
    const screen = await render(<ApiErrorNotice error={error} fallback={fallback} />)
    expect(screen.getByRole('alert')).toHaveTextContent(translated ? message : fallback)
    screen.getByText(/support-reference/)
    if (!translated) expect(screen.queryByText(message)).toBeNull()
  }
)
