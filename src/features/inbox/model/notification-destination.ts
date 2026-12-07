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
  | {
      type: 'budget'
      view: 'budget' | 'review' | 'period' | 'versions' | 'version'
      id?: string
      year?: string
      costCenterId?: string
    }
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
  const { code, target, subject, params } = notification
  // Budget review notifications are web-only even when the API points to a readable period.
  if (code.startsWith('BUDGET_REVIEW_') || code.startsWith('POLICY_') || target?.operationId === 'policyGet')
    return { type: 'web' }

  const targetId = isUuid(target?.pathParams?.id) ? target.pathParams.id : undefined
  const requestId =
    (target?.operationId === 'accessRequestGet' ||
      (target?.operationId === 'budgetCheckGet' && code === 'REQUEST_RESERVE_CONFIRMATION_NEEDED')) &&
    targetId &&
    (subject?.type !== 'ACCESS_REQUEST' || subject.id === targetId)
      ? targetId
      : subject?.type === 'ACCESS_REQUEST'
        ? subject.id
        : subject === null
          ? params.requestId
          : undefined
  const role = account?.roles.length === 1 ? account.roles[0] : undefined
  const manager = role === 'MANAGER' && !!account?.managerScope
  const spending = role === 'SPENDING_APPROVER'
  const yearValue = target?.pathParams?.year ?? params.year
  const year =
    (typeof yearValue === 'string' || typeof yearValue === 'number') && /^20\d{2}$/.test(String(yearValue))
      ? String(yearValue)
      : undefined
  const subjectId = notification.subject?.id
  const costCenterId = isUuid(params.costCenterId) ? params.costCenterId : undefined
  const stepNotice = code === 'STEP_ASSIGNED' || code === 'STEP_SLA_REMINDER'
  const expiryNotice = code === 'LICENSE_EXPIRY_REMINDER' || code === 'RENEWAL_WINDOW_OPENED'

  if (target) {
    const id = targetId
    const matchesSubject = (type: string) => subject?.type !== type || subject.id === id
    switch (target.operationId) {
      case 'accessRequestGet':
        if (!id || !matchesSubject('ACCESS_REQUEST')) return { type: 'web' }
        // These Mobile flows use the same request ID but open a role-specific screen.
        if (stepNotice || code === 'SPEND_QUEUE_REMINDER' || code === 'REQUEST_RESERVE_CONFIRMATION_NEEDED') break
        return { type: 'request', requestId: id }
      case 'spendApprovalGet':
        return spending && id && matchesSubject('ACCESS_REQUEST')
          ? { type: 'spending', requestId: id }
          : { type: 'web' }
      case 'returnRequestGet':
        return role && !spending && role !== 'SUPER_ADMIN' && id && matchesSubject('RETURN_REQUEST')
          ? { type: 'return-status', returnRequestId: id }
          : { type: 'web' }
      case 'ghostSeatQueueList':
        return manager ? { type: 'ghost-queue' } : { type: 'web' }
      case 'ghostSeatRecommendationGet':
        return manager && id && matchesSubject('GHOST_SEAT_RECOMMENDATION')
          ? { type: 'ghost-detail', recommendationId: id }
          : { type: 'web' }
      case 'budgetMine':
      case 'budgetMineVersionList':
        return manager
          ? { type: 'budget', view: target.operationId === 'budgetMine' ? 'budget' : 'versions', year, costCenterId }
          : { type: 'web' }
      case 'budgetVersionGet':
        return spending && id && matchesSubject('BUDGET_VERSION')
          ? { type: 'budget', view: 'version', id, year }
          : { type: 'web' }
      case 'budgetReviewPeriodList':
        return manager || spending ? { type: 'budget', view: 'review', year } : { type: 'web' }
      case 'budgetReviewPeriodGet':
        return (manager || spending) && id && matchesSubject('BUDGET_REVIEW_PERIOD')
          ? { type: 'budget', view: 'period', id, year }
          : { type: 'web' }
      case 'budgetSummary':
      case 'budgetTable':
        return spending ? { type: 'budget', view: 'budget', year } : { type: 'web' }
      case 'policyGet': {
        const policyCode = target.pathParams?.code
        return typeof policyCode === 'string' && /^[A-Z0-9-]{3,30}$/.test(policyCode)
          ? { type: 'published-policy', code: policyCode }
          : { type: 'web' }
      }
      case 'meSoftwareRightList':
        if (expiryNotice || code === 'PLAN_SWITCH_OLD_PLAN_REVOKING') break
        return role && !spending ? { type: 'software' } : { type: 'web' }
      case 'spendBatchGet':
        if (code === 'SPEND_BATCH_SUBMITTED') break
        return { type: 'web' }
      case 'budgetCheckGet':
        if (code === 'REQUEST_RESERVE_CONFIRMATION_NEEDED' && id && matchesSubject('ACCESS_REQUEST')) break
        return { type: 'web' }
      default:
        return { type: 'web' }
    }
  }

  switch (notification.code) {
    case 'SPEND_BATCH_SUBMITTED':
      return spending ? { type: 'spending-queue' } : { type: 'web' }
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
            costCenterId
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
  if (stepNotice) {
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
  if (expiryNotice) {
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
  if (requestCodes.has(notification.code) && isUuid(requestId)) {
    return { type: 'request', requestId }
  }
  return { type: 'web' }
}
