import type { QueueResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/spend-submission'

export function canSubmitSpendItem(item: QueueResponseDtoDataItemsItem) {
  return item.readyToSubmit && item.budgetOutcome !== 'BLOCKED'
}

export function canConfirmSpendReserve(item: QueueResponseDtoDataItemsItem) {
  return item.stage === 'RESERVE_CONFIRMATION' && canSubmitSpendItem(item) && !item.replyNoteRequired
}
