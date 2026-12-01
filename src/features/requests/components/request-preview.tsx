import { Feather } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { StyleSheet, Text, View } from 'react-native'

import { PressableFeedback } from '@/shared/ui/pressable-feedback'
import type { PreviewResponseDtoDataPreview } from '@/shared/api/generated/contracts/access-requests'
import type { MobileColors } from '@/shared/theme/colors'
import { useMobileTheme } from '@/shared/theme/theme-provider'

type Money = { amount: string; currency: string }

export function RequestPreview({
  preview,
  reason,
  isOneTime,
  onOpenAccess,
  onOpenRequest
}: {
  preview: PreviewResponseDtoDataPreview
  reason: string
  isOneTime: boolean
  onOpenAccess: (id: string) => void
  onOpenRequest: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const styles = createStyles(colors)
  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value)
  const date = (value: string) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return Number.isNaN(parsed.getTime())
      ? t('licenses.live.dateUnavailable')
      : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
  }
  const money = (value: Money) => {
    const valid = /^\d+(?:\.\d{1,6})?$/.test(value.amount) && /^[A-Z]{3}$/.test(value.currency)
    const digits = value.amount.replace(/[.]/g, '').replace(/^0+/, '')
    const amount = Number(value.amount)
    if (!valid || digits.length > 15 || !Number.isFinite(amount))
      return t('requests.createLive.reviewDetails.amountUnavailable')
    const fraction = value.amount.split('.')[1]?.length ?? 0
    return new Intl.NumberFormat(i18n.language, {
      style: 'currency',
      currency: value.currency,
      maximumFractionDigits: Math.max(2, fraction)
    }).format(amount)
  }
  const validId = (id: string) => /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)
  const assignmentId = preview.existingAccess?.assignmentId
  const openRequestId = preview.limits.openRequestId

  return (
    <View style={styles.content}>
      <View style={styles.sectionHeader}>
        <View style={styles.headerIcon}>
          <Feather name='check-circle' size={18} color={colors.primaryInk} />
        </View>
        <Text accessibilityRole='header' style={styles.heading}>
          {t('requests.createLive.review')}
        </Text>
      </View>
      <View style={styles.summary}>
        <Text style={styles.text}>
          {t('requests.createLive.selected', { app: preview.plan.applicationName, plan: preview.plan.planName })}
        </Text>
        <Text style={styles.text}>{t('requests.createLive.reviewDetails.reason', { reason })}</Text>
        {!isOneTime ? (
          <Text style={styles.text}>
            {preview.termMonths === null
              ? t('requests.createLive.reviewDetails.longTerm')
              : t('requests.live.months', { months: number(preview.termMonths) })}
          </Text>
        ) : null}
        <Text style={styles.text}>
          {t('requests.createLive.reviewDetails.limit', {
            count: number(preview.limits.openNewCount),
            max: number(preview.limits.openNewMax),
            date: date(preview.limits.resetsOn)
          })}
        </Text>
      </View>
      <View style={styles.sectionHeader}>
        <View style={styles.headerIcon}>
          <Feather name='credit-card' size={18} color={colors.primaryInk} />
        </View>
        <Text accessibilityRole='header' style={styles.heading}>
          {t('requests.createLive.reviewDetails.priceTitle')}
        </Text>
      </View>
      <View style={styles.detailCard}>
        {preview.priceSource === 'PLAN_REFERENCE' ? (
          <Text accessibilityRole='alert' style={styles.text}>
            {t('requests.createLive.reviewDetails.referencePrice')}
          </Text>
        ) : null}
        {preview.pricing.status === 'MISSING' ? (
          <Text style={styles.text}>{t('requests.createLive.reviewDetails.priceMissing')}</Text>
        ) : null}
        {preview.pricing.status === 'NOT_APPLICABLE' ? (
          <Text style={styles.text}>{t('requests.createLive.reviewDetails.priceNotApplicable')}</Text>
        ) : null}
        {preview.pricing.monthlyPrice && preview.pricing.months !== null ? (
          <Text style={styles.text}>
            {t('requests.createLive.reviewDetails.monthly', {
              amount: money(preview.pricing.monthlyPrice),
              months: number(preview.pricing.months)
            })}
          </Text>
        ) : null}
        {preview.pricing.amount ? (
          <Text style={styles.text}>
            {t('requests.createLive.reviewDetails.price', { amount: money(preview.pricing.amount) })}
          </Text>
        ) : null}
        {preview.cost ? (
          <>
            <Text style={styles.text}>
              {t('requests.createLive.reviewDetails.currentYear', {
                year: number(preview.cost.currentYear.year),
                amount: money(preview.cost.currentYear.amount)
              })}
            </Text>
            {preview.cost.currentYear.months !== null ? (
              <Text style={styles.text}>
                {t('requests.createLive.reviewDetails.costMonths', { months: number(preview.cost.currentYear.months) })}
              </Text>
            ) : null}
            {preview.cost.nextYear ? (
              <>
                <Text style={styles.text}>
                  {t('requests.createLive.reviewDetails.nextYear', {
                    date: date(preview.cost.nextYear.from),
                    amount: money(preview.cost.nextYear.amount)
                  })}
                </Text>
                {preview.cost.nextYear.months !== null ? (
                  <Text style={styles.text}>
                    {t('requests.createLive.reviewDetails.nextCostMonths', {
                      months: number(preview.cost.nextYear.months)
                    })}
                  </Text>
                ) : null}
              </>
            ) : null}
            {preview.cost.termCutAt ? (
              <Text style={styles.text}>
                {t('requests.createLive.reviewDetails.termCut', { date: date(preview.cost.termCutAt) })}
              </Text>
            ) : null}
          </>
        ) : null}
        {preview.costEstimate ? (
          <>
            {preview.costEstimate.label === 'ESTIMATE_NO_PROFILE' ? (
              <Text style={styles.text}>{t('requests.createLive.reviewDetails.noTaxProfile')}</Text>
            ) : null}
            <Text style={styles.total}>
              {t('requests.createLive.reviewDetails.totalEstimate', {
                amount: money(preview.costEstimate.totalPayable)
              })}
            </Text>
            <Text style={styles.text}>
              {t('requests.createLive.reviewDetails.taxEstimate', {
                amount: money(preview.costEstimate.nonDeductibleTax)
              })}
            </Text>
          </>
        ) : null}
        {preview.annualVendorAmount ? (
          <Text style={styles.text}>
            {t('requests.createLive.reviewDetails.annualVendor', { amount: money(preview.annualVendorAmount) })}
          </Text>
        ) : null}
      </View>
      <View style={styles.sectionHeader}>
        <View style={styles.headerIcon}>
          <Feather name='git-merge' size={18} color={colors.primaryInk} />
        </View>
        <Text accessibilityRole='header' style={styles.heading}>
          {t('requests.createLive.reviewDetails.chainTitle')}
        </Text>
      </View>
      {preview.chain.map((step) => (
        <View key={step.sequence} style={styles.step}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>{number(step.sequence)}</Text>
          </View>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>{t(`requests.createLive.reviewDetails.kinds.${step.kind}`)}</Text>
            <Text style={styles.text}>{t(`requests.createLive.reviewDetails.roles.${step.role}`)}</Text>
            {step.assignee ? (
              <Text style={styles.text}>
                {t('requests.createLive.reviewDetails.assignee', { name: step.assignee.fullName })}
              </Text>
            ) : null}
            <Text style={styles.text}>
              {t('requests.createLive.expectedDays', { days: number(step.expectedWorkingDays) })}
            </Text>
            {step.explanation ? (
              <Text style={styles.text}>{t(`requests.createLive.reviewDetails.explanations.${step.explanation}`)}</Text>
            ) : null}
            {step.waitingReason ? (
              <Text style={styles.text}>{t(`requests.createLive.reviewDetails.waiting.${step.waitingReason}`)}</Text>
            ) : null}
          </View>
        </View>
      ))}
      <Text style={styles.text}>
        {t('requests.createLive.expectedDays', { days: number(preview.totalExpectedWorkingDays) })}
      </Text>
      {assignmentId && validId(assignmentId) ? (
        <PressableFeedback accessibilityRole='button' onPress={() => onOpenAccess(assignmentId)} style={styles.action}>
          <Text style={styles.link}>{t('requests.createLive.reviewDetails.openAccess')}</Text>
        </PressableFeedback>
      ) : null}
      {preview.limits.refusal === 'HAS_OPEN_REQUEST' && openRequestId && validId(openRequestId) ? (
        <PressableFeedback
          accessibilityRole='button'
          onPress={() => onOpenRequest(openRequestId)}
          style={styles.action}
        >
          <Text style={styles.link}>{t('requests.createLive.reviewDetails.openRequest')}</Text>
        </PressableFeedback>
      ) : null}
    </View>
  )
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    content: { gap: 12 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
    headerIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center'
    },
    heading: { color: colors.foreground, fontSize: 16, fontWeight: '800', flex: 1 },
    summary: { backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 8 },
    detailCard: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 9 },
    text: { color: colors.foreground, fontSize: 13, lineHeight: 20 },
    total: { color: colors.primaryInk, fontSize: 15, lineHeight: 22, fontWeight: '800' },
    step: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 12
    },
    stepNumber: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center'
    },
    stepNumberText: { color: colors.primaryInk, fontWeight: '800', fontSize: 13 },
    stepContent: { flex: 1, gap: 3 },
    stepTitle: { color: colors.foreground, fontSize: 14, fontWeight: '800', lineHeight: 20 },
    action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    link: { color: colors.primaryInk, fontWeight: '700' }
  })
