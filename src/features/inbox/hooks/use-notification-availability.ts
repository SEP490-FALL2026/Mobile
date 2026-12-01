import { useQueryClient } from '@tanstack/react-query'

import { needDecisionList } from '@/shared/api/generated/api/need-decisions/need-decisions'
import { spendApprovalList } from '@/shared/api/generated/api/spend-approvals/spend-approvals'
import { useSession } from '@/shared/api/session-context'

import type { NotificationDestination } from '../model/notification-destination'

type Notice = {
  type: 'notice'
  messageKey: 'inbox.live.webOnly' | 'manager.live.notificationUnavailable' | 'spending.live.notificationUnavailable'
}

// Check the caller's current assignment before opening an approval route from the inbox.
export function useNotificationAvailability() {
  const client = useQueryClient()
  const session = useSession()

  return async (target: NotificationDestination): Promise<NotificationDestination | Notice> => {
    if (target.type === 'web') return { type: 'notice', messageKey: 'inbox.live.webOnly' }
    if (target.type !== 'manager' && target.type !== 'spending') return target

    const item = await client.fetchQuery({
      queryKey: ['session', 'notification-availability', target.type, target.requestId],
      staleTime: 0,
      retry: false,
      queryFn: ({ signal }) =>
        session.read(async (token) => {
          for (let page = 1; page <= 100; page += 1) {
            const options = { signal, headers: { Authorization: `Bearer ${token}` } }
            const result =
              target.type === 'manager'
                ? await needDecisionList({ page, pageSize: 100 }, options)
                : await spendApprovalList({ page, pageSize: 100 }, options)
            const data = result.data.data
            if (
              !data ||
              !Array.isArray(data.items) ||
              data.pagination?.page !== page ||
              !Number.isSafeInteger(data.pagination.totalPages) ||
              data.pagination.totalPages < 0
            ) {
              throw new Error('Missing or inconsistent notification assignment page')
            }
            const found = data.items.find((candidate) => candidate.requestId === target.requestId)
            if (found) return found
            if (page >= data.pagination.totalPages) return null
          }
          throw new Error('Notification assignment search exceeded page limit')
        })
    })

    if (target.type === 'manager') {
      if (!item && target.source === 'reminder') return { type: 'request', requestId: target.requestId }
      if (item && item.stepKind === 'NEED' && ['GRANT', 'RENEWAL', 'GROUP_GRANT'].includes(item.type)) return target
      return { type: 'notice', messageKey: 'manager.live.notificationUnavailable' }
    }
    return item ? target : { type: 'notice', messageKey: 'spending.live.notificationUnavailable' }
  }
}
