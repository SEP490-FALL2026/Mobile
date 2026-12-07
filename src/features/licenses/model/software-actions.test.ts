import { renewalTerm, softwareActions } from './software-actions'

test('offers renewal before the seven-day expiry flag, and excludes legacy K3 writes', () => {
  const right = {
    status: 'ACTIVE',
    provisioningType: 'K2',
    expectedEndDate: '2026-12-30',
    validUntil: null,
    successorAssignmentId: null,
    expiringSoon: false
  } as const
  expect(softwareActions(right)).toEqual({ renew: true, return: true })
  expect(softwareActions({ ...right, provisioningType: 'K3' })).toEqual({ renew: false, return: false })
  expect(softwareActions({ ...right, provisioningType: 'K4' })).toEqual({ renew: false, return: true })
})

test('supplies exactly one renewal term and honors the annual K1 fixed term', () => {
  expect(renewalTerm('K2', '', true, false)).toEqual({ longTerm: true })
  expect(renewalTerm('K1', '', false, true)).toEqual({ extensionMonths: 12 })
  expect(renewalTerm('K1', '10', false, false)).toEqual({ extensionMonths: 10 })
  expect(renewalTerm('K1', '12', false, false)).toEqual({ extensionMonths: 12 })
  expect(renewalTerm('K1', '13', false, false)).toBeUndefined()
  expect(renewalTerm('K5', '12', false, false)).toEqual({ extensionMonths: 12 })
})
