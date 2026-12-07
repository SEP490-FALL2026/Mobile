import { useMutation, useQueryClient } from '@tanstack/react-query'

import { assertDepartmentSoftware } from '@/shared/api/department-software'
import { accessRequestPreview, accessRequestSubmit } from '@/shared/api/generated/api/access-requests/access-requests'
import type { PreviewBodyDto, SubmitBodyDto } from '@/shared/api/generated/contracts/access-requests'
import { useSession } from '@/shared/api/session-context'

export function useLiveRequestCreate(departmentOnly: boolean) {
  const session = useSession()
  const client = useQueryClient()
  const preview = useMutation({
    retry: false,
    mutationFn: ({ body, reason, applicationId }: { body: PreviewBodyDto; reason: string; applicationId: string }) =>
      session.write(async (token) => {
        if (departmentOnly) await assertDepartmentSoftware(token, applicationId, body.planId)
        const result = await accessRequestPreview(body, { headers: { Authorization: `Bearer ${token}` } })
        if (!result.data.data || result.data.data.preview?.plan?.planId !== body.planId) {
          throw new Error('Missing or inconsistent preview')
        }
        return { input: body, reason, preview: result.data.data.preview }
      })
  })
  const submit = useMutation({
    retry: false,
    mutationFn: ({ body, applicationId }: { body: SubmitBodyDto; applicationId: string }) =>
      session.write(async (token) => {
        if (departmentOnly) await assertDepartmentSoftware(token, applicationId, body.planId)
        const result = await accessRequestSubmit(body, { headers: { Authorization: `Bearer ${token}` } })
        if (
          !result.data.data?.request.id ||
          !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(result.data.data.request.id)
        ) {
          throw new Error('Missing or invalid created request ID')
        }
        return result.data.data.request.id
      }),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ['session', 'requests'] })
    }
  })
  return { preview, submit }
}
