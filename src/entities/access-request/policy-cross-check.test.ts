import { readPolicyCrossCheck } from './policy-cross-check'

it('uses all held plans and only creates a retry for the same individual request', () => {
  const mismatch = {
    requestId: 'request',
    questionCode: '1.2-08',
    heldPlanName: 'Old',
    heldPlans: [{ planName: 'A' }, { planName: 'B' }]
  }
  const challenge = (row: object) => ({
    status: 422,
    info: {
      error: { code: 'POLICY.CROSS_CHECK_UNCONFIRMED', details: { mismatches: [row] } }
    }
  })
  expect(readPolicyCrossCheck(challenge(mismatch), 'request')).toEqual({
    confirmation: { requestId: 'request', questionCode: '1.2-08' },
    plans: ['A', 'B']
  })
  expect(readPolicyCrossCheck(challenge(mismatch), 'another')).toBeUndefined()
  expect(readPolicyCrossCheck(challenge({ ...mismatch, employeeId: 'employee' }), 'request')).toBeUndefined()
})
