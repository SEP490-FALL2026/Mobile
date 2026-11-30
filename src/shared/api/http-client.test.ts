import { authLogin, authLogout, authRefresh } from './generated/api/auth/auth'
import { meGet } from './generated/api/me/me'
import { setAppLanguage } from '../i18n/i18n'

afterEach(() => jest.restoreAllMocks())

test('sends the current app language on login, refresh and protected reads', async () => {
  const fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data: null }), { status: 200 })
    )
  await setAppLanguage('vi', false)
  await authLogin({ email: 'person@example.test', password: 'test-password' })
  expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Accept-Language')).toBe('vi')
  await setAppLanguage('en', false)
  await authRefresh({ refreshToken: 'refresh-test' })
  await meGet({ headers: { Authorization: 'Bearer test-token' } })
  for (const call of fetchMock.mock.calls.slice(1)) {
    expect(new Headers(call[1]?.headers).get('Accept-Language')).toBe('en')
  }
  expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('Authorization')).toBe('Bearer test-token')
  expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Content-Type')).toBe('application/json')
})

test('keeps the backend status, error code, details, request id and language on refusal', async () => {
  await setAppLanguage('vi', false)
  const payload = {
    success: false,
    error: {
      code: 'ACCESS_REQUEST.WITHDRAWAL_AFTER_DECISION',
      message: 'Yêu cầu đã có quyết định nên không thể rút.',
      details: { scope: 'REQUEST' },
      requestId: 'support-test'
    }
  }
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status: 409,
      headers: { 'Content-Language': 'vi' }
    })
  )
  await expect(meGet()).rejects.toMatchObject({ status: 409, info: payload, contentLanguage: 'vi' })
})

test('handles a 204 logout without trying to parse a JSON body', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
  const response = await authLogout({ refreshToken: 'refresh-test' })
  expect(response.status).toBe(204)
})
