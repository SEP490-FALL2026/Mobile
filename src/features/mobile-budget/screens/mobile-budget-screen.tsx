import { useQueries, useQuery } from '@tanstack/react-query'
import { Feather } from '@expo/vector-icons'
import { Redirect, useRouter } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { apiErrorInfo } from '@/shared/api/api-error'
import { budgetReviewFiguresGet } from '@/shared/api/generated/api/budget-review-figures/budget-review-figures'
import {
  budgetReviewPeriodGet,
  budgetReviewPeriodList
} from '@/shared/api/generated/api/budget-review-periods/budget-review-periods'
import { budgetVersionGet, budgetVersionList } from '@/shared/api/generated/api/budget-versions/budget-versions'
import {
  budgetMine,
  budgetMineVersionList,
  budgetSummary,
  budgetTable
} from '@/shared/api/generated/api/budgets/budgets'
import { useSession } from '@/shared/api/session-context'
import { useAccountProfile } from '@/shared/api/use-account-profile'
import { goBackOr } from '@/shared/lib/go-back-or'
import { isUuid } from '@/shared/lib/is-uuid'
import { useMobileTheme } from '@/shared/theme/theme-provider'
import { ApiErrorNotice } from '@/shared/ui/api-error-notice'
import { BackButton } from '@/shared/ui/back-button'
import { LoadingState } from '@/shared/ui/loading-state'
import { Pagination } from '@/shared/ui/pagination'
import { PressableFeedback } from '@/shared/ui/pressable-feedback'

import { canReadBudgetView, formatBudgetMoney, type BudgetView } from '../model/budget-display'

const PAGE_SIZE = 20
const lightPriority = { RED: 0, YELLOW: 1, UNDER: 2, GREEN: 3 }

function useRead<Data>(
  key: readonly unknown[],
  enabled: boolean,
  fetchData: (options: RequestInit) => Promise<{ data: { data?: Data } }>
) {
  const session = useSession()
  return useQuery({
    queryKey: ['session', 'mobile-budget', ...key],
    enabled: session.state === 'authenticated' && enabled,
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const result = await fetchData({ signal, headers: { Authorization: `Bearer ${token}` } })
        if (!result.data.data) throw new Error('Missing budget response data')
        return result.data.data
      })
  })
}

export function MobileBudgetScreen({
  view,
  id,
  initialYear,
  tablePage,
  initialCostCenterId
}: {
  view: BudgetView
  id?: string
  initialYear?: string
  tablePage?: string
  initialCostCenterId?: string
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useMobileTheme()
  const router = useRouter()
  const session = useSession()
  const profile = useAccountProfile()
  const account = !profile.isError ? profile.data : undefined
  const role = account?.roles.length === 1 ? account.roles[0] : undefined
  const manager = role === 'MANAGER'
  const permitted = canReadBudgetView(role, !!account?.managerScope, view)
  const scope = account?.managerScope?.departmentId ?? role
  const currentYear = Number(
    new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  )
  const [selectedYear, setYear] = useState(
    initialYear && /^20\d{2}$/.test(initialYear) ? Number(initialYear) : currentYear
  )
  const year = selectedYear
  const [page, setPage] = useState(1)
  const [yearListOpen, setYearListOpen] = useState(false)
  const [periodPage, setPeriodPage] = useState(1)
  const [costCenterId, setCostCenterId] = useState(isUuid(initialCostCenterId) ? initialCostCenterId : undefined)
  const paging = { year, page, pageSize: PAGE_SIZE }
  const detailId = isUuid(id) ? id : undefined
  const section = (name: string, ...rest: unknown[]) => [name, scope, ...rest]

  const mine = useRead(section('mine', year, costCenterId), permitted && manager && view === 'budget', (options) =>
    budgetMine({ year, costCenterId }, options)
  )
  const summary = useRead(section('summary', year), permitted && !manager && view === 'budget', (options) =>
    budgetSummary({ year }, options)
  )
  const centerPage = tablePage && /^\d{1,6}$/.test(tablePage) && Number(tablePage) > 0 ? Number(tablePage) : 1
  const rowPage = view === 'center' ? centerPage : page
  const table = useRead(
    section('table', year, rowPage),
    permitted && !manager && (view === 'budget' || (view === 'center' && !!detailId)),
    (options) => budgetTable({ ...paging, page: rowPage }, options)
  )
  const figures = useRead(section('figures', year, view, page), permitted && view === 'review', (options) =>
    budgetReviewFiguresGet(paging, options)
  )
  const periods = useRead(section('periods', year, periodPage), permitted && view === 'review', (options) =>
    budgetReviewPeriodList({ ...paging, page: periodPage }, options)
  )
  const period = useRead(section('period', detailId, page), permitted && view === 'period' && !!detailId, (options) =>
    budgetReviewPeriodGet(detailId!, { page, pageSize: PAGE_SIZE }, options)
  )
  const managerVersions = useRead(
    section('manager-versions', year, page, costCenterId),
    permitted && manager && view === 'versions',
    (options) => budgetMineVersionList({ ...paging, costCenterId }, options)
  )
  const availableYears = useQuery({
    queryKey: ['session', 'mobile-budget', 'available-years', scope, costCenterId],
    enabled:
      session.state === 'authenticated' && permitted && manager && ['budget', 'review', 'versions'].includes(view),
    queryFn: ({ signal }) =>
      session.read(async (token) => {
        const years = new Set<number>()
        let page = 1
        let totalPages = 1
        do {
          const response = await budgetMineVersionList(
            { page, pageSize: 100, costCenterId },
            { signal, headers: { Authorization: `Bearer ${token}` } }
          )
          const data = response.data.data
          if (!data || !Array.isArray(data.items) || !Number.isSafeInteger(data.pagination?.totalPages))
            throw new Error('Missing budget years')
          data.items.forEach((item) => years.add(item.year))
          totalPages = data.pagination.totalPages
          page += 1
        } while (page <= totalPages)
        return [...years].sort((a, b) => a - b)
      })
  })
  const companyVersions = useRead(
    section('company-versions', year, page),
    permitted && !manager && view === 'versions',
    (options) => budgetVersionList({ ...paging, state: 'SENT' }, options)
  )
  const version = useRead(section('version', detailId), permitted && view === 'version' && !!detailId, (options) =>
    budgetVersionGet(detailId!, options)
  )

  const centerError = apiErrorInfo(view === 'versions' ? managerVersions.error : mine.error)
  const centerDetails = centerError.details
  const centerOptions =
    permitted &&
    manager &&
    centerError.code === 'BUDGET.COST_CENTER_REQUIRED' &&
    typeof centerDetails === 'object' &&
    centerDetails !== null &&
    'costCenterIds' in centerDetails &&
    Array.isArray(centerDetails.costCenterIds)
      ? [...new Set(centerDetails.costCenterIds.filter(isUuid))]
      : []
  const centers = useQueries({
    queries: centerOptions.map((candidate) => ({
      queryKey: ['session', 'mobile-budget', ...section('mine', year, candidate)],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        session.read(async (token) => {
          const response = await budgetMine(
            { year, costCenterId: candidate },
            { signal, headers: { Authorization: `Bearer ${token}` } }
          )
          if (!response.data.data || response.data.data.budget.costCenter.id !== candidate)
            throw new Error('Missing budget cost center')
          return response.data.data
        })
    }))
  })

  const managerForbidden =
    manager &&
    [mine.error, figures.error, periods.error, period.error, managerVersions.error].some(
      (error) => apiErrorInfo(error).status === 403
    )
  const refreshProfile = profile.refetch
  useEffect(() => {
    if (managerForbidden) void refreshProfile()
  }, [managerForbidden, refreshProfile])

  function open(next: BudgetView, targetId?: string, targetPage?: number) {
    router.push({
      pathname: '/mobile-budget',
      params: {
        view: next,
        year: String(year),
        ...(targetId ? { id: targetId } : {}),
        ...(targetPage ? { tablePage: String(targetPage) } : {}),
        ...(costCenterId ? { costCenterId } : {})
      }
    })
  }

  const fmt = (value: Parameters<typeof formatBudgetMoney>[0]) =>
    formatBudgetMoney(value, i18n.language) ?? t('mobileBudget.unavailable')
  const number = (value: number) => new Intl.NumberFormat(i18n.language).format(value)
  const date = (value: string | null | undefined) =>
    value && Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(
          new Date(value)
        )
      : t('mobileBudget.unavailable')
  const label = (state: string) =>
    t(`mobileBudget.states.${state}` as 'mobileBudget.states.SENT', { defaultValue: t('mobileBudget.unavailable') })
  const title = t(
    view === 'budget' ? (manager ? 'mobileBudget.department' : 'mobileBudget.company') : `mobileBudget.${view}`
  )
  const text = (value: ReactNode) => <Text style={{ color: colors.foreground }}>{value}</Text>
  const pair = (name: string, value: ReactNode) => (
    <View style={styles.pair}>
      <Text style={[styles.pairCell, { color: colors.muted }]}>{name}</Text>
      <Text style={[styles.pairCell, styles.pairValue, { color: colors.foreground }]}>{value}</Text>
    </View>
  )
  const card = (name: string, children: ReactNode, onPress?: () => void, key = name) => {
    const body = (
      <>
        <Text style={[styles.heading, { color: colors.foreground }]}>{name}</Text>
        {children}
      </>
    )
    const style = [styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]
    return onPress ? (
      <PressableFeedback key={key} accessibilityRole='button' style={style} onPress={onPress}>
        {body}
      </PressableFeedback>
    ) : (
      <View key={key} style={style}>
        {body}
      </View>
    )
  }
  function queryState(query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }) {
    if (query.isPending) return <LoadingState label={t('mobileBudget.loading')} />
    if (query.isError)
      return (
        <View style={styles.content}>
          <ApiErrorNotice error={query.error} fallback={t('mobileBudget.loadError')} />
          <PressableFeedback accessibilityRole='button' onPress={() => void query.refetch()}>
            {text(t('account.retry'))}
          </PressableFeedback>
        </View>
      )
    return null
  }
  const paginate = (current: number, pages: number | undefined, onChange: (page: number) => void) =>
    pages && pages > 1 ? <Pagination page={current} totalPages={pages} onChange={onChange} /> : null
  const balance = (item: {
    status?: string
    base: Parameters<typeof fmt>[0]
    reserve: Parameters<typeof fmt>[0]
    total: Parameters<typeof fmt>[0]
    effectiveBudget: { total: Parameters<typeof fmt>[0] } | null
    committed: Parameters<typeof fmt>[0]
    spent: Parameters<typeof fmt>[0]
    pendingSpend: Parameters<typeof fmt>[0]
    remainingBase: Parameters<typeof fmt>[0]
    remainingWithReserve: Parameters<typeof fmt>[0]
    overBudget: boolean
  }) => (
    <>
      {item.base == null || item.status === 'NO_BUDGET' || item.status === 'NO_ACTIVE_BUDGET' ? (
        text(t('mobileBudget.noBudget'))
      ) : (
        <>
          {pair(t('mobileBudget.base'), fmt(item.base))}
          {pair(t('mobileBudget.reserve'), fmt(item.reserve))}
          {pair(t('mobileBudget.total'), fmt(item.total))}
          {pair(t('mobileBudget.effective'), fmt(item.effectiveBudget?.total))}
        </>
      )}
      {pair(t('mobileBudget.committed'), fmt(item.committed))}
      {pair(t('mobileBudget.spent'), fmt(item.spent))}
      {pair(t('mobileBudget.pending'), fmt(item.pendingSpend))}
      {pair(t('mobileBudget.remainingBase'), fmt(item.remainingBase))}
      {pair(t('mobileBudget.remainingReserve'), fmt(item.remainingWithReserve))}
      {item.overBudget ? <Text style={{ color: colors.danger }}>{t('mobileBudget.over')}</Text> : null}
    </>
  )
  const center = table.data?.items.find((item) => item.costCenter.id === detailId)
  const periodDetails = period.data?.period
  const versionDetails = version.data?.version
  const mineBudget = mine.data?.budget
  const centerPicker = centers.map((query) => {
    const costCenter = query.data?.budget.costCenter
    return costCenter
      ? card(costCenter.name, null, () => setCostCenterId(costCenter.id), costCenter.id)
      : queryState(query)
  })
  const pageTitle = view === 'center' && center ? center.costCenter.name : title

  if (session.state === 'anonymous') return <Redirect href='/' />
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton label={t('common.back')} onPress={() => goBackOr(router, '/home')} />
        <Text accessibilityRole='header' style={[styles.title, { color: colors.foreground }]}>
          {pageTitle}
        </Text>
        {profile.isPending ? (
          <LoadingState label={t('mobileBudget.loading')} />
        ) : profile.isError ? (
          queryState(profile)
        ) : !permitted || managerForbidden ? (
          text(t('mobileBudget.unavailableForRole'))
        ) : (
          <>
            {['budget', 'review', 'versions'].includes(view) ? (
              manager ? (
                <View style={styles.yearChoices}>
                  {queryState(availableYears)}
                  {availableYears.data && availableYears.data.length > 0 ? (
                    <PressableFeedback
                      accessibilityRole='button'
                      accessibilityLabel={t('mobileBudget.selectYear')}
                      accessibilityState={{ expanded: yearListOpen }}
                      onPress={() => setYearListOpen(!yearListOpen)}
                      style={[styles.yearTrigger, { borderColor: colors.border, backgroundColor: colors.surface }]}
                    >
                      <Text style={[styles.yearValue, { color: colors.foreground }]}>{String(year)}</Text>
                      <Feather name={yearListOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
                    </PressableFeedback>
                  ) : null}
                  {yearListOpen
                    ? availableYears.data?.map((availableYear) => (
                        <PressableFeedback
                          key={availableYear}
                          accessibilityRole='button'
                          accessibilityState={{ selected: availableYear === year }}
                          onPress={() => {
                            setYear(availableYear)
                            setPage(1)
                            setPeriodPage(1)
                            setCostCenterId(undefined)
                            setYearListOpen(false)
                          }}
                          style={[
                            styles.yearChoice,
                            {
                              borderColor: colors.border,
                              backgroundColor: availableYear === year ? colors.primarySoft : colors.surface
                            }
                          ]}
                        >
                          <Text style={[styles.yearValue, { color: colors.foreground }]}>{String(availableYear)}</Text>
                        </PressableFeedback>
                      ))
                    : null}
                </View>
              ) : (
                <View style={[styles.year, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {!manager ? (
                    <PressableFeedback
                      accessibilityRole='button'
                      disabled={year <= 2000}
                      onPress={() => {
                        setYear(year - 1)
                        setPage(1)
                        setPeriodPage(1)
                        setCostCenterId(undefined)
                      }}
                      style={styles.yearAction}
                    >
                      {text(t('mobileBudget.previousYear'))}
                    </PressableFeedback>
                  ) : null}
                  <Text style={[styles.yearValue, { color: colors.foreground }]}>{String(year)}</Text>
                  {!manager ? (
                    <PressableFeedback
                      accessibilityRole='button'
                      disabled={year >= 2100}
                      onPress={() => {
                        setYear(year + 1)
                        setPage(1)
                        setPeriodPage(1)
                        setCostCenterId(undefined)
                      }}
                      style={styles.yearAction}
                    >
                      {text(t('mobileBudget.nextYear'))}
                    </PressableFeedback>
                  ) : null}
                </View>
              )
            ) : null}
            {view === 'budget' && manager ? (
              <>
                {centers.length ? centerPicker : queryState(mine)}
                {mineBudget
                  ? card(
                      mineBudget.costCenter.name,
                      <>
                        {balance(mineBudget)}
                        {mineBudget.cycle ? pair(t('mobileBudget.cycle'), label(mineBudget.cycle.status)) : null}
                        {mineBudget.version ? pair(t('mobileBudget.version'), number(mineBudget.version.number)) : null}
                        {mineBudget.proposal
                          ? pair(t('mobileBudget.proposal'), label(mineBudget.proposal.state))
                          : null}
                      </>
                    )
                  : null}
                {card(t('mobileBudget.review'), null, () => open('review'))}
                {card(t('mobileBudget.versions'), null, () => open('versions'))}
              </>
            ) : null}
            {view === 'budget' && !manager ? (
              <>
                {queryState(summary)}
                {summary.data
                  ? card(
                      t('mobileBudget.summary'),
                      <>
                        {pair(t('mobileBudget.ceiling'), fmt(summary.data.annualCeiling))}
                        {pair(t('mobileBudget.sharedReserve'), fmt(summary.data.sharedPoolReserve))}
                        {pair(t('mobileBudget.spent'), fmt(summary.data.companySpent))}
                        {pair(t('mobileBudget.sharedUnallocated'), fmt(summary.data.sharedPoolUnallocated))}
                        {pair(t('mobileBudget.unattributed'), fmt(summary.data.seatMonthsWithoutCostCenter))}
                        {pair(t('mobileBudget.lastInvoice'), date(summary.data.lastInvoiceRecordedAt))}
                        {summary.data.sharedPoolOverReserve ? text(t('mobileBudget.over')) : null}
                      </>
                    )
                  : null}
                {Object.values(summary.data?.totals ?? {}).map((total) =>
                  card(
                    total.currency,
                    <>
                      {balance({ ...total, overBudget: total.overBudgetCount > 0 })}
                      {pair(t('mobileBudget.centers'), number(total.costCenterCount))}
                      {pair(t('mobileBudget.over'), number(total.overBudgetCount))}
                    </>
                  )
                )}
                {queryState(table)}
                {table.data?.items.map((item) =>
                  card(
                    item.costCenter.name,
                    text(
                      item.base && item.status !== 'NO_BUDGET'
                        ? fmt(item.effectiveBudget?.total)
                        : t('mobileBudget.noBudget')
                    ),
                    () => open('center', item.costCenter.id, page),
                    item.costCenter.id
                  )
                )}
                {paginate(page, table.data?.pagination.totalPages, setPage)}
              </>
            ) : null}
            {view === 'center'
              ? detailId
                ? (queryState(table) ??
                  (center ? card(center.costCenter.code, balance(center)) : text(t('mobileBudget.empty'))))
                : text(t('mobileBudget.empty'))
              : null}
            {view === 'review' ? (
              <>
                {queryState(figures)}
                {figures.data
                  ? text(t('mobileBudget.month', { month: number(figures.data.asOfMonth), year: String(year) }))
                  : null}
                {figures.data?.items.map((item) =>
                  card(
                    item.costCenter?.name ?? t('mobileBudget.sharedReserve'),
                    <>
                      {pair(t('mobileBudget.light'), label(item.light))}
                      {pair(t('mobileBudget.forecast'), fmt(item.forecast))}
                      {pair(t('mobileBudget.remainingBase'), fmt(item.remaining))}
                      {item.pacePercent !== null
                        ? pair(t('mobileBudget.pace'), t('mobileBudget.percent', { value: item.pacePercent }))
                        : null}
                    </>,
                    undefined,
                    item.costCenter?.id ?? 'shared'
                  )
                )}
                {paginate(page, figures.data?.pagination.totalPages, setPage)}
                {queryState(periods)}
                {periods.data?.items
                  .filter((item) => [3, 6, 9].includes(item.month))
                  .map((item) =>
                    card(
                      t('mobileBudget.month', { month: number(item.month), year: String(item.year) }),
                      text(label(item.state)),
                      () => open('period', item.id),
                      item.id
                    )
                  )}
                {paginate(periodPage, periods.data?.pagination.totalPages, setPeriodPage)}
                {manager ? text(t('mobileBudget.explainWeb')) : null}
              </>
            ) : null}
            {view === 'period'
              ? detailId
                ? (queryState(period) ??
                  (periodDetails ? (
                    <>
                      {card(
                        t('mobileBudget.month', {
                          month: number(periodDetails.month),
                          year: String(periodDetails.year)
                        }),
                        <>
                          {pair(t('mobileBudget.status'), label(periodDetails.state))}
                          {pair(t('mobileBudget.due'), date(periodDetails.explanationsDueOn))}
                          {pair(t('mobileBudget.signed'), date(periodDetails.signedAt))}
                          {periodDetails.company && !manager
                            ? pair(t('mobileBudget.spent'), fmt(periodDetails.company.spent))
                            : null}
                        </>
                      )}
                      {[...(period.data?.items ?? [])]
                        .sort((a, b) => lightPriority[a.light] - lightPriority[b.light])
                        .map((item) =>
                          card(
                            item.costCenter?.name ?? t('mobileBudget.sharedReserve'),
                            <>
                              {pair(t('mobileBudget.light'), label(item.light))}
                              {pair(t('mobileBudget.spent'), fmt(item.spent))}
                              {pair(t('mobileBudget.remainingBase'), fmt(item.remaining))}
                              {pair(t('mobileBudget.forecast'), fmt(item.forecast))}
                              {item.changedAfterSnapshot
                                ? pair(t('mobileBudget.changed'), fmt(item.changedAfterSnapshot))
                                : null}
                              {pair(t('mobileBudget.explanation'), label(item.explanationStatus))}
                              {item.explanation
                                ? text(
                                    [item.explanation.cause, item.explanation.persistence, item.explanation.action]
                                      .filter(Boolean)
                                      .join('\n')
                                  )
                                : null}
                            </>,
                            undefined,
                            item.id
                          )
                        )}
                      {paginate(page, period.data?.pagination.totalPages, setPage)}
                      {manager ? text(t('mobileBudget.explainWeb')) : null}
                    </>
                  ) : (
                    text(t('mobileBudget.empty'))
                  )))
                : text(t('mobileBudget.empty'))
              : null}
            {view === 'versions' ? (
              manager ? (
                <>
                  {centers.length ? centerPicker : queryState(managerVersions)}
                  {managerVersions.data?.items.map((item) =>
                    card(
                      t('mobileBudget.versionNumber', { number: number(item.number) }),
                      <>
                        {pair(t('mobileBudget.status'), label(item.state))}
                        {pair(t('mobileBudget.sent'), date(item.sentAt))}
                        {pair(t('mobileBudget.base'), fmt(item.base))}
                        {pair(t('mobileBudget.reserve'), fmt(item.reserve))}
                        {pair(t('mobileBudget.total'), fmt(item.total))}
                      </>,
                      undefined,
                      item.id
                    )
                  )}
                  {managerVersions.data?.items.length === 0 ? text(t('mobileBudget.empty')) : null}
                  {paginate(page, managerVersions.data?.pagination.totalPages, setPage)}
                </>
              ) : (
                <>
                  {queryState(companyVersions)}
                  {companyVersions.data?.items.map((item) =>
                    card(item.costCenter.name, text(fmt(item.total)), () => open('version', item.id), item.id)
                  )}
                  {companyVersions.data?.items.length === 0 ? text(t('mobileBudget.empty')) : null}
                  {paginate(page, companyVersions.data?.pagination.totalPages, setPage)}
                </>
              )
            ) : null}
            {view === 'version'
              ? detailId
                ? (queryState(version) ??
                  (versionDetails
                    ? card(
                        versionDetails.costCenter.name,
                        <>
                          {pair(t('mobileBudget.version'), number(versionDetails.number))}
                          {pair(t('mobileBudget.status'), label(versionDetails.state))}
                          {pair(t('mobileBudget.sent'), date(versionDetails.sentAt))}
                          {pair(t('mobileBudget.base'), fmt(versionDetails.base))}
                          {versionDetails.baseReason ? text(versionDetails.baseReason) : null}
                          {pair(t('mobileBudget.reserve'), fmt(versionDetails.reserve))}
                          {versionDetails.reserveReason ? text(versionDetails.reserveReason) : null}
                          {pair(t('mobileBudget.total'), fmt(versionDetails.total))}
                          {pair(t('mobileBudget.carried'), fmt(versionDetails.carriedOverNextYear))}
                          {versionDetails.belowCarriedOver
                            ? pair(t('mobileBudget.shortfall'), fmt(versionDetails.carriedOverShortfall))
                            : null}
                          {versionDetails.noProposalSubmitted ? text(t('mobileBudget.noProposal')) : null}
                          {versionDetails.decision?.reason ? text(versionDetails.decision.reason) : null}
                          {text(t('mobileBudget.decideWeb'))}
                        </>
                      )
                    : text(t('mobileBudget.empty'))))
                : text(t('mobileBudget.empty'))
              : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 32, gap: 16 },
  title: { fontSize: 26, fontWeight: '800' },
  heading: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 },
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  pairCell: { flex: 1, fontSize: 14, lineHeight: 21 },
  pairValue: { textAlign: 'right', fontWeight: '600' },
  year: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderWidth: 1,
    borderRadius: 16
  },
  yearValue: { fontSize: 17, fontWeight: '700' },
  yearChoices: { gap: 4 },
  yearTrigger: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 18,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  yearChoice: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 18, minHeight: 48, justifyContent: 'center' },
  yearAction: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 }
})
