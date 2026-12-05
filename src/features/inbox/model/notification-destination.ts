import type { NotificationListResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/notifications'
import type { MeResponseDtoData } from '@/shared/api/generated/contracts/me'

export type NotificationDestination =
  | { type: 'request'; requestId: string }
  | { type: 'manager'; requestId: string; source: 'assigned' | 'reminder' }
  | { type: 'spending'; requestId: string }
  | { type: 'spending-queue' }
  | { type: 'software'; planId?: string; newPlanId?: string }
  | { type: 'software-detail'; assignmentId: string }
  | { type: 'return-status'; returnRequestId: string }
  | { type: 'ghost-queue' }
  | { type: 'ghost-detail'; recommendationId: string }
  | { type: 'submit-spending'; requestId: string }
  | { type: 'published-policy'; code: string }
  | { type: 'budget'; view: 'budget' | 'versions' | 'version'; id?: string; year?: string; costCenterId?: string }
  | { type: 'web' }

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)

const requestCodes = new Set([
  'REQUEST_SUBMITTED',
  'REQUEST_GRANTED',
  'REQUEST_NEED_APPROVED',
  'REQUEST_NEED_REJECTED',
  'REQUEST_REJECTED',
  'REQUEST_RETURNED',
  'REQUEST_IT_REJECTED',
  'REQUEST_SPEND_APPROVED',
  'REQUEST_SPEND_REJECTED',
  'REQUEST_FAILED',
  'REQUEST_WITHDRAWN',
  'REQUEST_WITHDRAWAL_PENDING',
  'REQUEST_CANCELLED',
  'REQUEST_CANCELLED_BENEFICIARY_GONE',
  'REQUEST_WAITING_CONTROLLED',
  'REQUEST_WAITING_ENDED',
  'REQUEST_BUDGET_BLOCKED',
  'REQUEST_RETURNED_AT_DECISION',
  'STEP_CLOSED_BY_WITHDRAWAL',
  'STEP_SLA_REMINDER'
])

export function notificationDestination(
  notification: NotificationListResponseDtoDataItemsItem,
  account: MeResponseDtoData | undefined
): NotificationDestination {
  if (notification.code === 'SPEND_BATCH_SUBMITTED') {
    return account?.roles.length === 1 && account.roles[0] === 'SPENDING_APPROVER'
      ? { type: 'spending-queue' }
      : { type: 'web' }
  }
  const requestId =
    notification.subject?.type === 'ACCESS_REQUEST'
      ? notification.subject.id
      : notification.subject === null
        ? notification.params.requestId
        : undefined
  const role = account?.roles.length === 1 ? account.roles[0] : undefined
  const manager = role === 'MANAGER' && !!account?.managerScope
  const yearValue = notification.params.year
  const year =
    (typeof yearValue === 'string' || typeof yearValue === 'number') && /^20\d{2}$/.test(String(yearValue))
      ? String(yearValue)
      : undefined
  const subjectId = notification.subject?.id
  switch (notification.code) {
    case 'SPEND_QUEUE_REMINDER':
    case 'REQUEST_RESERVE_CONFIRMATION_NEEDED':
      return manager && isUuid(requestId) ? { type: 'submit-spending', requestId } : { type: 'web' }
    case 'GHOST_SEAT_NEW':
      return manager ? { type: 'ghost-queue' } : { type: 'web' }
    case 'GHOST_SEAT_DECISION_OVERDUE':
    case 'GHOST_SEAT_RETURNED': {
      const recommendationId =
        notification.subject?.type === 'GHOST_SEAT_RECOMMENDATION' ? subjectId : notification.params.recommendationId
      return manager && isUuid(recommendationId) ? { type: 'ghost-detail', recommendationId } : { type: 'web' }
    }
    case 'RETURN_REQUESTED':
    case 'RETURN_COMPLETED':
    case 'RETURN_FAILED':
      return notification.subject?.type === 'RETURN_REQUEST' &&
        isUuid(subjectId) &&
        role &&
        role !== 'SPENDING_APPROVER' &&
        role !== 'SUPER_ADMIN'
        ? { type: 'return-status', returnRequestId: subjectId }
        : { type: 'web' }
    case 'BUDGET_QUARTER_REVIEW_HEAD':
      return manager
        ? {
            type: 'budget',
            view: 'budget',
            year,
            costCenterId: isUuid(notification.params.costCenterId) ? notification.params.costCenterId : undefined
          }
        : { type: 'web' }
    case 'BUDGET_VERSION_ISSUED':
    case 'BUDGET_VERSION_DECIDED':
      return manager ? { type: 'budget', view: 'versions', year } : { type: 'web' }
    case 'BUDGET_VERSION_AWAITING_DECISION':
      return role === 'SPENDING_APPROVER' && notification.subject?.type === 'BUDGET_VERSION' && isUuid(subjectId)
        ? { type: 'budget', view: 'version', id: subjectId, year }
        : { type: 'web' }
    case 'PLAN_SWITCH_OLD_PLAN_REVOKING':
      return {
        type: 'software',
        planId: isUuid(notification.params.planId) ? notification.params.planId : undefined,
        newPlanId: isUuid(notification.params.newPlanId) ? notification.params.newPlanId : undefined
      }
    case 'STEP_SLA_ESCALATION':
      return isUuid(requestId) ? { type: 'request', requestId } : { type: 'web' }
    case 'POLICY_PUBLISHED':
      return typeof notification.params.policyCode === 'string' &&
        /^[A-Z0-9-]{3,30}$/.test(notification.params.policyCode)
        ? { type: 'published-policy', code: notification.params.policyCode }
        : { type: 'web' }
  }
  if (notification.code === 'STEP_ASSIGNED' || notification.code === 'STEP_SLA_REMINDER') {
    if (
      notification.params.stepKind === 'NEED' &&
      account?.roles.length === 1 &&
      account.roles[0] === 'MANAGER' &&
      account.managerScope &&
      isUuid(requestId)
    )
      return { type: 'manager', requestId, source: notification.code === 'STEP_ASSIGNED' ? 'assigned' : 'reminder' }
    if (
      notification.params.stepKind === 'SPEND_APPROVAL' &&
      account?.roles.length === 1 &&
      account.roles[0] === 'SPENDING_APPROVER' &&
      isUuid(requestId)
    )
      return { type: 'spending', requestId }
    if (notification.code === 'STEP_ASSIGNED' || notification.params.stepKind !== 'NEED') return { type: 'web' }
  }
  if (['LICENSE_EXPIRY_REMINDER', 'RENEWAL_WINDOW_OPENED'].includes(notification.code)) {
    if (notification.params.audience !== 'EMPLOYEE') return { type: 'web' }
    const assignmentId =
      notification.subject?.type === 'LicenseAssignment' || notification.subject?.type === 'LICENSE_ASSIGNMENT'
        ? notification.subject.id
        : notification.subject === null
          ? notification.params.assignmentId
          : undefined
    return isUuid(assignmentId) ? { type: 'software-detail', assignmentId } : { type: 'web' }
  }
  if (
    ['REVOCATION_UPCOMING', 'REVOCATION_CANCELLED'].includes(notification.code) ||
    (notification.code === 'TRANSFER_RIGHTS_REVOKING' && notification.params.employeeId === account?.employee.id)
  ) {
    return { type: 'software' }
  }
  if (notification.code === 'STEP_SLA_REMINDER' && notification.params.stepKind !== 'NEED') return { type: 'web' }
  if (!requestCodes.has(notification.code)) {
    if (
      notification.target?.operationId === 'accessRequestGet' &&
      notification.subject?.type === 'ACCESS_REQUEST' &&
      notification.target.pathParams?.id === requestId &&
      isUuid(requestId)
    )
      return { type: 'request', requestId }
    return { type: 'web' }
  }
  if (isUuid(requestId)) {
    return { type: 'request', requestId }
  }
  return { type: 'web' }
}
