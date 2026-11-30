import { i18n } from '../i18n/i18n'

export class ApiHttpError extends Error {
  readonly contentLanguage: string | null

  constructor(
    readonly status: number,
    readonly info: unknown,
    readonly headers: Headers
  ) {
    super('API request was refused')
    this.name = 'ApiHttpError'
    this.contentLanguage = headers.get('Content-Language')
  }
}

// Orval's fetch mutator contract includes the parsed body, status and response headers.
export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers)
  headers.set('Accept-Language', i18n.resolvedLanguage === 'en' ? 'en' : 'vi')
  const response = await fetch(url, { ...options, headers })
  const contentType = response.headers.get('Content-Type') ?? ''
  let data: unknown
  if (![204, 205, 304].includes(response.status)) {
    if (response.ok && /^(application\/(octet-stream|pdf)|image\/)/i.test(contentType)) {
      data = await response.blob()
    } else {
      const body = await response.text()
      if (body) {
        if (response.ok && /^(text\/(markdown|html))/i.test(contentType)) data = body
        else {
          try {
            data = JSON.parse(body)
          } catch {
            if (response.ok && contentType.includes('json')) throw new Error('Invalid API JSON response')
            data = response.ok ? body : undefined
          }
        }
      }
    }
  }
  if (!response.ok) throw new ApiHttpError(response.status, data, response.headers)
  return { data, status: response.status, headers: response.headers } as T
}
