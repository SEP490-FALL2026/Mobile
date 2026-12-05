import type { MySoftwarePageResponseDtoDataItemsItem } from '@/shared/api/generated/contracts/me'

type Right = Pick<
  MySoftwarePageResponseDtoDataItemsItem,
  'status' | 'provisioningType' | 'expectedEndDate' | 'validUntil' | 'successorAssignmentId'
>

export function softwareActions(right: Right) {
  const active = right.status === 'ACTIVE' && right.provisioningType !== 'K3'
  return {
    renew:
      active &&
      right.provisioningType !== 'K4' &&
      !!(right.expectedEndDate || right.validUntil) &&
      !right.successorAssignmentId,
    return: active
  }
}

export function renewalTerm(type: Right['provisioningType'], value: string, longTerm: boolean, annual: boolean) {
  if (type === 'K1' && annual) return { extensionMonths: 12 }
  if (type !== 'K1' && type !== 'K2' && type !== 'K5') return undefined
  if (type !== 'K1' && longTerm) return { longTerm: true as const }
  const months = Number(value)
  if (!/^\d{1,2}$/.test(value) || months < 1 || months > (type === 'K1' ? 9 : 12)) return undefined
  return { extensionMonths: months }
}
