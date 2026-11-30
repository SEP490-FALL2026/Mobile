import { apiErrorMessage, apiSuccessMessage } from './api-message'
import { setAppLanguage } from '../i18n/i18n'

beforeEach(async () => setAppLanguage('vi', false))

function refusal(code: string, message: string, contentLanguage?: string) {
  return {
    status: 409,
    contentLanguage,
    info: { error: { code, message, requestId: 'support', details: { scope: 'REQUEST' } } }
  }
}

test('shows translated backend errors while keeping the code-based fallback for untranslated codes', () => {
  expect(
    apiErrorMessage(refusal('ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION', 'Đã có quyết định.', 'vi'), 'fallback')
  ).toBe('Đã có quyết định.')
  expect(apiErrorMessage(refusal('INTERNAL_SERVER_ERROR', 'private stack', 'vi'), 'fallback')).toBe('fallback')
})

test('keeps local copy for the deployed old backend and for errors in a different language', () => {
  expect(
    apiErrorMessage(refusal('ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION', 'The request was decided.'), 'fallback')
  ).toBe('fallback')
  expect(
    apiErrorMessage(refusal('ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION', 'The request was decided.', 'en'), 'fallback')
  ).toBe('fallback')
  expect(apiErrorMessage(null, 'fallback')).toBe('fallback')
})

test('accepts English after switching the app language', async () => {
  await setAppLanguage('en', false)
  expect(
    apiErrorMessage(refusal('ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION', 'Already decided.', 'en'), 'fallback')
  ).toBe('Already decided.')
})

test('uses success text when available and falls back for null, missing or outdated text', () => {
  expect(apiSuccessMessage({ messageText: 'Đã lưu.', contentLanguage: 'vi' }, 'fallback')).toBe('Đã lưu.')
  expect(apiSuccessMessage({ messageText: null }, 'fallback')).toBe('fallback')
  expect(apiSuccessMessage({}, 'fallback')).toBe('fallback')
  expect(apiSuccessMessage({ messageText: 'Saved.', contentLanguage: 'en' }, 'fallback')).toBe('fallback')
})
