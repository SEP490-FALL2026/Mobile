export function formatApiMoney(value: { amount: string; currency: string } | null | undefined, locale: string) {
  if (!value || !/^[A-Z]{3}$/.test(value.currency) || !/^-?\d{1,16}(\.\d{1,2})?$/.test(value.amount)) return undefined
  const [whole, fraction = ''] = value.amount.split('.')
  const decimals = fraction.replace(/0+$/, '')
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: value.currency,
    minimumFractionDigits: decimals.length,
    maximumFractionDigits: decimals.length
  })
  const wholeAmount = Number(whole)
  const safeWhole = Number.isSafeInteger(wholeAmount)
  if (safeWhole && !decimals) return formatter.format(wholeAmount || 0)

  // Android's formatter only accepts numbers. For large amounts, format a safe placeholder
  // of the same width and restore the original digits without rounding the API value.
  const digits = whole.replace(/^-/, '')
  const placeholder = safeWhole
    ? wholeAmount
    : Number(`${whole.startsWith('-') ? '-' : ''}${'1'.repeat(digits.length)}`)
  const numberingSystem = formatter.resolvedOptions().numberingSystem
  const digitFormatter = numberingSystem === 'latn' ? undefined : new Intl.NumberFormat(locale, { numberingSystem })
  const renderDigits = (value: string) =>
    digitFormatter ? value.replace(/\d/g, (digit) => digitFormatter.format(Number(digit))) : value
  let offset = 0
  return formatter
    .formatToParts(placeholder)
    .map((part) => {
      if (part.type === 'fraction') return renderDigits(decimals)
      if (safeWhole || part.type !== 'integer') return part.value
      const end = offset + Array.from(part.value).length
      const value = renderDigits(digits.slice(offset, end))
      offset = end
      return value
    })
    .join('')
}
