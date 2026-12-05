import type { QueueResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/spend-submission'

export function canSubmitSpendItem(item: QueueResponseDtoDataItemsItem) {
  return Boolean(item.beneficiary) && item.readyToSubmit && item.stage !== 'BLOCKED' && item.budgetOutcome !== 'BLOCKED'
}

export function canConfirmSpendReserve(item: QueueResponseDtoDataItemsItem) {
  return item.stage === 'RESERVE_CONFIRMATION' && canSubmitSpendItem(item) && !item.replyNoteRequired
}
