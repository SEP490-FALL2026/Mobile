import { i18n } from '../i18n/i18n'
import { apiErrorInfo } from './api-error'
import { translatedErrorCodes } from './translated-error-codes'

const appLanguage = () => (i18n.resolvedLanguage === 'en' ? 'en' : 'vi')

export function apiErrorMessage(error: unknown, fallback: string): string {
  const info = apiErrorInfo(error)
  return info.code &&
    translatedErrorCodes.has(info.code) &&
    info.contentLanguage === appLanguage() &&
    info.message?.trim()
    ? info.message
    : fallback
}

export function apiSuccessMessage(
  response: { messageText?: string | null; contentLanguage?: string | null } | undefined,
  fallback: string
): string {
  return response?.messageText?.trim() && (!response.contentLanguage || response.contentLanguage === appLanguage())
    ? response.messageText
    : fallback
}
