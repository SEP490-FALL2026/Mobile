import { Redirect, useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import { useSession } from '@/shared/api/session-context'
import { mayCreateRequest } from '@/shared/api/request-eligibility'
import { listsSoftwarePlan, requiresDepartmentSoftware, useDepartmentSoftware } from '@/shared/api/department-software'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'

import { LiveSoftwareCard } from '../components/live-software-card'
import { useSoftwareDetail } from '../hooks/use-software-detail'
import { useRenewalOpening, useSoftwareReturns } from '../hooks/use-software-actions'
import { softwareActions } from '../model/software-actions'

export function LiveSoftwareDetailsScreen({ assignmentId }: { assignmentId: string }) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  const router = useRouter()
  const session = useSession()
  const detail = useSoftwareDetail(assignmentId)
  const profile = useAccountProfile()
  const returns = useSoftwareReturns(assignmentId, !detail.isError && !!detail.data)
  const renewalOpening = useRenewalOpening(assignmentId)
  const permitted = !profile.isError && mayCreateRequest(profile.data)
  const actions = detail.data && permitted ? softwareActions(detail.data) : undefined
  const departmentOnly = requiresDepartmentSoftware(profile.data?.roles[0])
  const department = useDepartmentSoftware(
    departmentOnly && !!actions?.renew && !detail.isError,
    profile.data?.employee.department?.code
  )
  const canRenew =
    !!actions?.renew &&
    (!departmentOnly ||
      (!!detail.data &&
        department.isSuccess &&
        listsSoftwarePlan(department.data, detail.data.application.id, detail.data.plan.id)))
  const returnRecord = returns.isError ? undefined : returns.data

  if (session.state === 'anonymous') return <Redirect href='/' />
  const formatDate = (value: string) => {
    const date = new Date(`${value}T00:00:00Z`)
    return Number.isNaN(date.getTime())
      ? t('licenses.live.dateUnavailable')
      : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
  }
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/my-software')} />
        <Text accessibilityRole='header' style={styles.title}>
          {t('licenses.live.detailTitle')}
        </Text>
        {session.state === 'loading' || detail.isLoading ? (
          <Text accessibilityRole='progressbar' style={styles.text}>
            {t('licenses.live.loading')}
          </Text>
        ) : null}
        {detail.isError ? (
          <>
            <ApiErrorNotice error={detail.error} fallback={t('licenses.live.error')} style={styles.error} />
            <PressableFeedback accessibilityRole='button' onPress={() => void detail.refetch()} style={styles.action}>
              <Text style={styles.link}>{t('licenses.live.retry')}</Text>
            </PressableFeedback>
          </>
        ) : null}
        {!detail.isError && detail.data === null ? (
          <Text style={styles.text}>{t('licenses.live.detailNotFound')}</Text>
        ) : null}
        {!detail.isError && detail.data ? (
          <>
            <LiveSoftwareCard item={detail.data} />
            {detail.data.grantedOn ? (
              <Text style={styles.text}>
                {t('licenses.live.grantedOn', { date: formatDate(detail.data.grantedOn) })}
              </Text>
            ) : detail.data.effectiveFromLabel ? (
              <Text style={styles.text}>{detail.data.effectiveFromLabel}</Text>
            ) : null}
            {detail.data.validUntil ? (
              <Text style={styles.text}>
                {t('licenses.live.validUntil', { date: formatDate(detail.data.validUntil) })}
              </Text>
            ) : null}
            {detail.data.successorAssignmentId ? <Text style={styles.text}>{t('licenses.live.renewed')}</Text> : null}
            {canRenew && renewalOpening ? (
              <Text style={styles.text}>
                {t('licenses.live.actions.openOn', {
                  date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                    renewalOpening
                  )
                })}
              </Text>
            ) : canRenew ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() =>
                  router.push({
                    pathname: '/my-software/actions/[softwareId]',
                    params: { softwareId: assignmentId, action: 'renew' }
                  })
                }
              >
                <Text style={styles.link}>{t('licenses.live.actions.renew')}</Text>
              </PressableFeedback>
            ) : null}
            {department.isError && actions?.renew && departmentOnly ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() => void department.refetch()}
              >
                <Text style={styles.link}>{t('licenses.live.retry')}</Text>
              </PressableFeedback>
            ) : null}
            {returnRecord ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() =>
                  router.push({
                    pathname: '/return-requests/[returnRequestId]',
                    params: { returnRequestId: returnRecord.id }
                  })
                }
              >
                <Text style={styles.link}>{t(`licenses.live.actions.state.${returnRecord.state}`)}</Text>
              </PressableFeedback>
            ) : null}
            {actions?.return && returns.isSuccess && returnRecord?.state !== 'AWAITING_REVOCATION' ? (
              <PressableFeedback
                accessibilityRole='button'
                style={styles.action}
                onPress={() =>
                  router.push({
                    pathname: '/my-software/actions/[softwareId]',
                    params: { softwareId: assignmentId, action: 'return' }
                  })
                }
              >
                <Text style={styles.link}>{t('licenses.live.actions.return')}</Text>
              </PressableFeedback>
            ) : null}
            {returns.isError ? (
              <>
                <ApiErrorNotice error={returns.error} fallback={t('licenses.live.error')} style={styles.error} />
                <PressableFeedback
                  accessibilityRole='button'
                  onPress={() => void returns.refetch()}
                  style={styles.action}
                >
                  <Text style={styles.link}>{t('licenses.live.retry')}</Text>
                </PressableFeedback>
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background, experimental_backgroundImage: colors.backgroundGradient },
    content: { padding: 20, gap: 16 },
    action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    link: { color: colors.primaryInk, fontWeight: '700' },
    title: { color: colors.foreground, fontSize: 24, fontWeight: '700' },
    text: { color: colors.foreground, fontSize: 14, lineHeight: 21 },
    error: { color: colors.danger, fontSize: 14 }
  })
