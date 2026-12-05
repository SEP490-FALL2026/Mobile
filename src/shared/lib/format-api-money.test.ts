import { formatApiMoney } from './format-api-money'

describe('formatApiMoney with number-only Intl', () => {
  const prototype = Intl.NumberFormat.prototype
  const formatDescriptor = Object.getOwnPropertyDescriptor(prototype, 'format')
  if (!formatDescriptor?.get) throw new Error('Expected Intl.NumberFormat.format getter')
  const nativeGetter = formatDescriptor.get

  beforeEach(() => {
    const formatToParts = prototype.formatToParts

    Object.defineProperty(prototype, 'format', {
      ...formatDescriptor,
      get(this: Intl.NumberFormat) {
        const nativeFormat: Intl.NumberFormat['format'] = nativeGetter.call(this)
        return (value: number | bigint) => {
          if (typeof value === 'bigint') throw new TypeError('Cannot convert BigInt to number')
          return nativeFormat(value)
        }
      }
    })
    jest.spyOn(prototype, 'formatToParts').mockImplementation(function (this: Intl.NumberFormat, value) {
      if (typeof value === 'bigint') throw new TypeError('Cannot convert BigInt to number')
      return formatToParts.call(this, value)
    })
  })

  afterEach(() => {
    Object.defineProperty(prototype, 'format', formatDescriptor)
    jest.restoreAllMocks()
  })

  it.each([
    ['1200', '$1,200'],
    ['-0.50', '-$0.5'],
    ['-9999999999999999', '-$9,999,999,999,999,999'],
    ['9007199254740993.05', '$9,007,199,254,740,993.05']
  ])('preserves %s without passing BigInt to Intl', (amount, expected) => {
    expect(formatApiMoney({ amount, currency: 'USD' }, 'en-US')).toBe(expected)
  })
})
