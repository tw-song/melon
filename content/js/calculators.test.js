import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blankInputs, calculators, getCalculator, setExchangeRates, setProgramContext } from './calculators.js'
import { formatDuration, parseLooseNumber } from './format.js'

function run(id, overrides = {}) {
  const calc = getCalculator(id)
  return calc.compute({ ...calc.defaults, ...overrides })
}

test('parses loose numbers and formats durations', () => {
  assert.equal(parseLooseNumber('1,000.50'), 1000.5)
  assert.equal(parseLooseNumber('$2,500'), 2500)
  assert.equal(parseLooseNumber('7.'), 7)
  assert.equal(parseLooseNumber(''), null)
  assert.equal(formatDuration(0), '0 months')
  assert.equal(formatDuration(1), '1 month')
  assert.equal(formatDuration(12), '1 year')
  assert.equal(formatDuration(14), '1 year 2 months')
  assert.equal(formatDuration(0.5), '15 days')
  assert.equal(formatDuration(18.5), '1 year 6 months 15 days')
})

test('compound interest matches the closed-form future value', () => {
  const result = run('compound', {
    principal: '10000',
    annualRate: '7',
    years: '10',
    compounds: '12',
    contributionFrequency: 'monthly',
    contribution: '100',
  })
  assert.equal(result.ok, true)
  const r = 0.07 / 12
  const n = 120
  const expected = 10000 * (1 + r) ** n + 100 * (((1 + r) ** n - 1) / r)
  assert.ok(Math.abs(result.result.raw.futureValue - expected) < 0.02)
  assert.equal(result.result.raw.totalContributed, 22000)
  assert.ok(Math.abs(result.result.raw.interestEarned - (expected - 22000)) < 0.02)
})

test('more frequent compounding grows a lump sum faster', () => {
  const annual = run('compound', {
    principal: '10000',
    annualRate: '7',
    years: '10',
    compounds: '1',
    contributionFrequency: 'none',
    contribution: '0',
  })
  const daily = run('compound', {
    principal: '10000',
    annualRate: '7',
    years: '10',
    compounds: '365',
    contributionFrequency: 'none',
    contribution: '0',
  })
  assert.equal(annual.ok, true)
  assert.equal(daily.ok, true)
  assert.ok(daily.result.raw.futureValue > annual.result.raw.futureValue)
  assert.equal(annual.result.raw.totalContributed, 10000)
})

test('yearly deposits with no growth are the sum of the deposits', () => {
  const result = run('compound', {
    principal: '0',
    annualRate: '0',
    years: '10',
    compounds: '12',
    contributionFrequency: 'yearly',
    contribution: '1000',
  })
  assert.equal(result.ok, true)
  assert.ok(Math.abs(result.result.raw.futureValue - 10000) < 0.01)
})

test('extreme growth is rejected instead of returning infinity', () => {
  const result = run('compound', {
    annualRate: '100',
    years: '100',
    compounds: '365',
    contributionFrequency: 'none',
    contribution: '0',
  })
  assert.equal(result.ok, false)
  assert.match(result.formError, /too large/i)
})

test('mortgage separates housing costs from the loan', () => {
  const result = run('mortgage', {
    price: '450000',
    down: '90000',
    annualRate: '6',
    years: '30',
    tax: '5400',
    insurance: '1800',
    hoa: '0',
    extra: '0',
  })
  assert.equal(result.ok, true)
  assert.equal(result.result.raw.loanAmount, 360000)
  assert.equal(result.result.raw.fundingFee, 0)
  assert.ok(result.result.raw.monthlyHousing > result.result.raw.monthlyPayment)
  const rejected = run('mortgage', { down: '500000' })
  assert.equal(rejected.ok, false)
  assert.ok(rejected.fieldErrors.down)
})

test('VA loan uses the purchase funding fee', () => {
  const common = {
    loanType: 'va',
    price: '200000',
    annualRate: '0',
    years: '30',
    months: '0',
    days: '0',
    tax: '0',
    insurance: '0',
    hoa: '0',
    extra: '0',
  }
  const first = run('mortgage', { ...common, vaUse: 'first', vaFeeMode: 'rolled', down: '0' })
  assert.equal(first.ok, true)
  assert.equal(first.result.raw.fundingFeeRate, 0.0215)
  assert.equal(first.result.raw.fundingFee, 4300)
  assert.equal(first.result.raw.baseLoan, 200000)
  assert.equal(first.result.raw.loanAmount, 204300)
  assert.ok(Math.abs(first.result.raw.monthlyPayment - 204300 / 360) < 0.001)
  assert.ok(Math.abs(first.result.raw.suggestedPayment - 204300 / 180) < 0.01)
  assert.match(first.result.formula.join('\n'), /2\.15%/)
  assert.match(first.result.formula.join('\n'), /no monthly mortgage insurance/)

  const five = run('mortgage', { ...common, vaUse: 'first', vaFeeMode: 'rolled', down: '10000' })
  assert.equal(five.result.raw.fundingFee, 2850)
  assert.equal(five.result.raw.loanAmount, 192850)

  const justUnderFive = run('mortgage', { ...common, vaUse: 'first', vaFeeMode: 'rolled', down: '9999' })
  assert.equal(justUnderFive.result.raw.fundingFeeRate, 0.0215)

  const ten = run('mortgage', { ...common, vaUse: 'first', vaFeeMode: 'rolled', down: '20000' })
  assert.equal(ten.result.raw.fundingFee, 2250)
  assert.equal(ten.result.raw.fundingFeeRate, 0.0125)

  const again = run('mortgage', { ...common, vaUse: 'subsequent', vaFeeMode: 'rolled', down: '0' })
  assert.equal(again.result.raw.fundingFee, 6600)
  assert.equal(again.result.raw.loanAmount, 206600)

  const againFive = run('mortgage', { ...common, vaUse: 'subsequent', vaFeeMode: 'rolled', down: '10000' })
  assert.equal(againFive.result.raw.fundingFeeRate, 0.015)

  const exempt = run('mortgage', { ...common, vaUse: 'exempt', down: '0' })
  assert.equal(exempt.result.raw.fundingFee, 0)
  assert.equal(exempt.result.raw.loanAmount, 200000)

  const upfront = run('mortgage', { ...common, vaUse: 'first', vaFeeMode: 'upfront', down: '0' })
  assert.equal(upfront.result.raw.fundingFee, 4300)
  assert.equal(upfront.result.raw.loanAmount, 200000)
  assert.equal(upfront.result.raw.dueAtClosing, 4300)
  assert.match(upfront.result.stats.map((stat) => stat.label).join('\n'), /Due at closing/)
})

test('savings goal solves both time and payment', () => {
  const time = run('savings', {
    goal: '1200',
    current: '0',
    annualRate: '0',
    mode: 'time',
    monthly: '100',
    years: '5',
  })
  assert.equal(time.ok, true)
  assert.equal(time.result.raw.months, 12)

  const payment = run('savings', {
    goal: '12000',
    current: '0',
    annualRate: '0',
    mode: 'payment',
    monthly: '0',
    years: '1',
  })
  assert.equal(payment.ok, true)
  assert.ok(Math.abs(payment.result.raw.monthlyPayment - 1000) < 0.01)
})

test('net worth rolls up assets, debts, and monthly bills', () => {
  const savings = { ...getCalculator('savings').defaults, current: '10000' }
  const mortgage = { ...getCalculator('mortgage').defaults, price: '300000', down: '60000' }
  const subscriptions = { ...getCalculator('subscriptions').defaults, discount: 'student' }
  setProgramContext({ savings, mortgage, subscriptions })

  const result = run('networth', {
    entries: JSON.stringify([
      { kind: 'asset', name: 'Checking', amount: '2000' },
      { kind: 'debt', name: 'Personal loan', amount: '500' },
      { kind: 'bill', name: 'Electric', amount: '90' },
      { kind: 'asset', name: '', amount: '' },
    ]),
  })
  const sub = getCalculator('subscriptions').compute(subscriptions)
  assert.equal(result.ok, true)
  assert.equal(sub.ok, true)
  assert.ok(Math.abs(result.result.raw.assets - 312000) < 0.01)
  assert.ok(Math.abs(result.result.raw.debts - 240500) < 0.01)
  assert.ok(Math.abs(result.result.raw.net - 71500) < 0.01)
  assert.ok(Math.abs(result.result.raw.monthly - (sub.result.raw.monthly + 90)) < 0.01)
  assert.ok(Math.abs(result.result.raw.afterYear - (71500 - result.result.raw.monthly * 12)) < 0.02)
  const names = result.result.schedule.rows.map((row) => row.item)
  assert.deepEqual(names, ['Savings', 'Home', 'Checking', 'Mortgage', 'Personal loan', 'Subscriptions', 'Electric'])

  setProgramContext({
    creditcard: {
      ...getCalculator('creditcard').defaults,
      cards: JSON.stringify([{ name: 'Visa', balance: '800', apr: '18', minimum: '25' }]),
    },
    rent: { ...getCalculator('rent').defaults, rent: '1800', deposit: '1800', insurance: '0', utilities: '0', parking: '0', pet: '0' },
    savings: { ...getCalculator('savings').defaults },
  })
  const borrowed = run('networth')
  assert.equal(borrowed.ok, true)
  assert.ok(Math.abs(borrowed.result.raw.assets - 1800) < 0.01)
  assert.ok(Math.abs(borrowed.result.raw.debts - 800) < 0.01)
  assert.ok(Math.abs(borrowed.result.raw.net - 1000) < 0.01)
  assert.ok(Math.abs(borrowed.result.raw.monthly - 1800) < 0.01)
  const borrowedNames = borrowed.result.schedule.rows.map((row) => row.item)
  assert.ok(borrowedNames.includes('Visa'))
  assert.ok(borrowedNames.includes('Rent'))
  assert.equal(borrowedNames.includes('Savings'), false)

  setProgramContext(null)
  const empty = run('networth')
  assert.equal(empty.ok, true)
  assert.equal(empty.result.raw.net, 0)
  assert.equal(empty.result.raw.monthly, 0)
  assert.equal(empty.result.schedule.rows[0].item, 'Nothing counted yet')

  const bad = run('networth', { entries: JSON.stringify([{ kind: 'debt', name: 'IOU', amount: 'nope' }]) })
  assert.equal(bad.ok, false)
  assert.ok(bad.fieldErrors['entries-0-amount'])
})

test('return reports CAGR and a loss', () => {
  const gain = run('return', { initial: '100', final: '121', years: '2' })
  assert.equal(gain.ok, true)
  assert.ok(Math.abs(gain.result.raw.cagr - 0.1) < 1e-10)
  assert.ok(Math.abs(gain.result.raw.simpleReturn - 0.21) < 1e-10)
  assert.equal(gain.result.headline.tone, 'positive')

  const loss = run('return', { initial: '10000', final: '7600', years: '2' })
  assert.equal(loss.ok, true)
  assert.equal(loss.result.headline.tone, 'negative')
  assert.ok(loss.result.raw.cagr < 0)
})

test('years, months, and days add into one term', () => {
  const monthsOnly = run('mortgage', {
    price: '1800', down: '0', annualRate: '0', years: '0', months: '18', days: '0', tax: '0', insurance: '0', hoa: '0', extra: '0',
  })
  assert.equal(monthsOnly.ok, true)
  assert.ok(Math.abs(monthsOnly.result.raw.monthlyPayment - 100) < 0.01)
  assert.equal(monthsOnly.result.raw.payoffMonths, 18)

  const withDays = run('mortgage', {
    price: '300', down: '0', annualRate: '0', years: '1', months: '0', days: '15', tax: '0', insurance: '0', hoa: '0', extra: '0',
  })
  assert.equal(withDays.ok, true)
  assert.ok(Math.abs(withDays.result.raw.payoffMonths - 12.5) < 1e-9)
  assert.match(withDays.result.formula.join('\n'), /12\.5 months/)

  const blank = run('mortgage', { years: '0', months: '0', days: '0' })
  assert.equal(blank.ok, false)
  assert.match(blank.fieldErrors.term, /at least 1 day/)
})

test('rent rolls fees into monthly housing and compounds the annual increase', () => {
  const flat = run('rent', {
    rent: '1000',
    years: '1',
    increase: '0',
    insurance: '120',
    utilities: '50',
    parking: '0',
    pet: '0',
    deposit: '1000',
  })
  assert.equal(flat.ok, true)
  assert.ok(Math.abs(flat.result.raw.monthlyHousing - 1060) < 0.01)
  assert.ok(Math.abs(flat.result.raw.moveIn - 2060) < 0.01)
  assert.ok(Math.abs(flat.result.raw.totalHousing - 12720) < 0.01)

  const raised = run('rent', {
    rent: '1000',
    years: '2',
    increase: '10',
    insurance: '0',
    utilities: '0',
    parking: '0',
    pet: '0',
    deposit: '0',
  })
  assert.equal(raised.ok, true)
  assert.ok(Math.abs(raised.result.raw.totalHousing - 25200) < 0.01)
  assert.equal(raised.result.schedule.rows[1].rent, '$1,100.00')
  assert.equal(raised.result.raw.freeMonths, 0)
})

test('rent-free months waive base rent at the start and leave fees in place', () => {
  const twoFree = run('rent', {
    rent: '1000',
    years: '1',
    promo: 'free',
    freeMonths: '2',
    increase: '0',
    insurance: '0',
    utilities: '50',
    parking: '0',
    pet: '0',
    deposit: '0',
  })
  assert.equal(twoFree.ok, true)
  assert.ok(Math.abs(twoFree.result.raw.monthlyHousing - 1050) < 0.01)
  assert.ok(Math.abs(twoFree.result.raw.totalRent - 10000) < 0.01)
  assert.ok(Math.abs(twoFree.result.raw.rentWaived - 2000) < 0.01)
  assert.ok(Math.abs(twoFree.result.raw.totalHousing - 10600) < 0.01)
  assert.ok(Math.abs(twoFree.result.raw.moveIn - 50) < 0.01)
  assert.ok(Math.abs(twoFree.result.raw.effective - 10600 / 12) < 0.01)
  assert.equal(twoFree.result.headline.label, 'Effective monthly')
  assert.equal(twoFree.result.schedule.rows[0].free, '2 months')

  const acrossYears = run('rent', {
    rent: '1000',
    years: '2',
    promo: 'free',
    freeMonths: '14',
    increase: '10',
    insurance: '0',
    utilities: '0',
    parking: '0',
    pet: '0',
    deposit: '0',
  })
  assert.equal(acrossYears.ok, true)
  assert.ok(Math.abs(acrossYears.result.raw.rentWaived - 14200) < 0.01)
  assert.ok(Math.abs(acrossYears.result.raw.totalHousing - 11000) < 0.01)
  assert.equal(acrossYears.result.schedule.rows[0].free, '12 months')
  assert.equal(acrossYears.result.schedule.rows[1].free, '2 months')

  const partial = run('rent', {
    rent: '2000',
    years: '1',
    promo: 'free',
    freeMonths: '1.5',
    increase: '0',
    insurance: '0',
    utilities: '0',
    parking: '0',
    pet: '0',
    deposit: '500',
  })
  assert.equal(partial.ok, true)
  assert.ok(Math.abs(partial.result.raw.rentWaived - 3000) < 0.01)
  assert.ok(Math.abs(partial.result.raw.totalHousing - 21000) < 0.01)
  assert.ok(Math.abs(partial.result.raw.moveIn - 500) < 0.01)

  const tooLong = run('rent', { promo: 'free', freeMonths: '13', years: '1' })
  assert.equal(tooLong.ok, false)
  assert.match(tooLong.fieldErrors.freeTerm, /longer than the lease/)

  const none = run('rent', { promo: 'free', freeMonths: '0' })
  assert.equal(none.ok, false)

  const halfYear = run('rent', {
    rent: '1000',
    years: '1',
    months: '6',
    days: '0',
    increase: '10',
    insurance: '0',
    utilities: '0',
    parking: '0',
    pet: '0',
    deposit: '0',
  })
  assert.equal(halfYear.ok, true)
  assert.equal(halfYear.result.raw.months, 18)
  assert.ok(Math.abs(halfYear.result.raw.totalHousing - 18600) < 0.01)
  assert.equal(halfYear.result.schedule.rows[1].rent, '$1,100.00')

  const shortLease = run('rent', { years: '0', months: '0', days: '0' })
  assert.equal(shortLease.ok, false)
})

test('sales tax uses the selected state rate and an optional local rate', () => {
  const calc = getCalculator('salestax')
  const states = calc.fields.find((field) => field.key === 'state')
  assert.equal(states.options.length, 50)

  const california = run('salestax', { price: '100', quantity: '1', state: 'CA', local: '0' })
  assert.equal(california.ok, true)
  assert.ok(Math.abs(california.result.raw.tax - 7.25) < 0.001)
  assert.ok(Math.abs(california.result.raw.total - 107.25) < 0.001)

  const oregon = run('salestax', { price: '80', quantity: '1', state: 'OR', local: '0' })
  assert.equal(oregon.ok, true)
  assert.equal(oregon.result.raw.tax, 0)
  assert.equal(oregon.result.raw.total, 80)

  const local = run('salestax', { price: '100', quantity: '1', state: 'NY', local: '4.5' })
  assert.equal(local.ok, true)
  assert.ok(Math.abs(local.result.raw.tax - 8.5) < 0.001)
  assert.ok(Math.abs(local.result.raw.subtotal - 100) < 0.001)
  assert.equal(local.result.all.rows.length, 50)
  assert.equal(local.result.all.rows[0].state, 'New York')
  assert.equal(local.result.all.rows[0].rate, '8.5%')

  const several = run('salestax', { price: '10', quantity: '3', state: 'CA', local: '0' })
  assert.ok(Math.abs(several.result.raw.subtotal - 30) < 0.001)
  assert.ok(Math.abs(several.result.raw.tax - 2.175) < 0.001)

  const noted = run('salestax', { price: '80', quantity: '1', state: 'OR', local: '0', comment: 'Notebook' })
  assert.equal(noted.ok, true)
  assert.equal(noted.result.raw.tax, 0)
  assert.equal(noted.result.raw.total, 80)
  assert.equal(noted.result.schedule.rows[0].line, 'Notebook')
  assert.match(noted.result.headline.detail, /Notebook/)

  const listed = run('salestax', {
    entry: 'list',
    state: 'CA',
    local: '0',
    items: JSON.stringify([
      { comment: 'Milk', price: '10', quantity: '1' },
      { comment: 'Bread', price: '20', quantity: '2' },
    ]),
  })
  assert.equal(listed.ok, true)
  assert.ok(Math.abs(listed.result.raw.subtotal - 50) < 0.001)
  assert.ok(Math.abs(listed.result.raw.tax - 3.625) < 0.001)
  assert.equal(listed.result.raw.lines, 2)
  assert.equal(listed.result.raw.quantity, 3)
  assert.equal(listed.result.schedule.rows[0].line, 'Milk')
  assert.equal(listed.result.schedule.rows[1].line, 'Bread × 2')

  const blank = run('salestax', {
    entry: 'list',
    items: JSON.stringify([{ comment: '', price: '', quantity: '1' }]),
  })
  assert.equal(blank.ok, false)
  assert.equal(blank.fieldErrors['item-0-price'], 'Enter a number')

  const unused = run('salestax', {
    entry: 'list',
    state: 'OR',
    local: '0',
    items: JSON.stringify([{ comment: '', price: '', quantity: '' }]),
  })
  assert.equal(unused.ok, true)
  assert.equal(unused.fieldErrors, undefined)
  assert.equal(unused.result.raw.total, 0)
})

test('credit card payoff counts months until the balance is gone', () => {
  const single = JSON.stringify([{ name: 'Card', balance: '1000', apr: '12', minimum: '25' }])
  const result = run('creditcard', { view: 'methods', method: 'avalanche', payment: '100', cards: single })
  assert.equal(result.ok, true)
  const periods = Math.log(100 / (100 - 10)) / Math.log(1.01)
  assert.equal(result.result.raw.payoffMonths, Math.ceil(periods - 1e-9))
  assert.ok(Math.abs(result.result.raw.totalPaid - (1000 + result.result.raw.totalInterest)) < 0.02)
  assert.ok(result.result.raw.totalInterest > 50 && result.result.raw.totalInterest < 70)
  assert.ok(Math.abs(result.result.raw.suggestedIncome - result.result.raw.suggestedPayment / 0.36) < 0.01)
  const suggested = run('creditcard', { view: 'methods', method: 'avalanche', payment: String(result.result.raw.suggestedPayment), cards: single })
  assert.equal(suggested.ok, true)
  assert.ok(suggested.result.raw.payoffMonths <= 36)

  const low = run('creditcard', { view: 'methods', method: 'avalanche', payment: '20', cards: single })
  assert.equal(low.ok, true)
  assert.equal(low.result.raw.paidOff, true)
  assert.ok(low.result.raw.payoffMonths > result.result.raw.payoffMonths)
  assert.match(low.fieldErrors.payment, /Minimum payment needs to be higher/)
  assert.match(low.result.headline.warning, /Minimum payment needs to be higher/)

  const withBlank = run('creditcard', {
    view: 'methods',
    method: 'avalanche',
    payment: '100',
    cards: JSON.stringify([
      { name: 'Card', balance: '1000', apr: '12', minimum: '25' },
      { name: '', balance: '', apr: '', minimum: '' },
    ]),
  })
  assert.equal(withBlank.ok, true)
  assert.equal(withBlank.result.raw.payoffMonths, result.result.raw.payoffMonths)
  assert.equal(withBlank.fieldErrors['cards-1-balance'], undefined)

  const short = run('creditcard', {
    view: 'methods',
    method: 'minimums',
    cards: JSON.stringify([{ name: 'Card', balance: '1000', apr: '12', minimum: '10' }]),
  })
  assert.equal(short.ok, true)
  assert.equal(short.result.raw.paidOff, false)
  assert.match(short.fieldErrors['cards-0-minimum'], /higher/i)
  assert.equal(short.result.headline.value, 'Balance grows')
})

test('snowball and avalanche pay cards in different orders', () => {
  const cards = JSON.stringify([
    { name: 'Store', balance: '100', apr: '10', minimum: '10' },
    { name: 'Visa', balance: '400', apr: '30', minimum: '20' },
  ])
  const snowball = run('creditcard', { view: 'methods', method: 'snowball', payment: '80', cards })
  const avalanche = run('creditcard', { view: 'methods', method: 'avalanche', payment: '80', cards })
  assert.equal(snowball.ok, true)
  assert.equal(avalanche.ok, true)
  assert.deepEqual(snowball.result.raw.order, ['Store', 'Visa'])
  assert.deepEqual(avalanche.result.raw.order, ['Visa', 'Store'])
  assert.ok(avalanche.result.raw.totalInterest < snowball.result.raw.totalInterest)

  const zero = JSON.stringify([
    { name: 'Big', balance: '100', apr: '0', minimum: '10' },
    { name: 'Small', balance: '40', apr: '0', minimum: '10' },
  ])
  const flat = run('creditcard', { view: 'methods', method: 'snowball', payment: '30', cards: zero })
  assert.equal(flat.ok, true)
  assert.equal(flat.result.raw.payoffMonths, 5)
  assert.equal(flat.result.raw.totalInterest, 0)
  assert.deepEqual(flat.result.raw.order, ['Small', 'Big'])
})

test('credit utilization divides balances by optional credit limits', () => {
  const cards = JSON.stringify([
    { name: 'Visa', balance: '3000', apr: '20', minimum: '100', limit: '10000' },
    { name: 'Store', balance: '2000', apr: '20', minimum: '50', limit: '5000' },
    { name: 'Cash', balance: '500', apr: '0', minimum: '25' },
  ])
  const result = run('creditcard', { view: 'utilization', method: 'avalanche', payment: '400', cards })
  assert.equal(result.ok, true)
  assert.ok(Math.abs(result.result.raw.utilization - 5000 / 15000) < 1e-9)
  assert.equal(result.result.raw.utilizationBalance, 5000)
  assert.equal(result.result.raw.utilizationLimit, 15000)
  const visa = result.result.schedule.rows.find((row) => row.card === 'Visa')
  const cash = result.result.schedule.rows.find((row) => row.card === 'Cash')
  assert.equal(visa.utilization, '30.00%')
  assert.equal(visa.limit, '$10,000.00')
  assert.equal(cash.utilization, '—')
  assert.equal(cash.limit, '—')
  assert.match(result.result.formula.join('\n'), /1 card is left out/)

  const omitted = run('creditcard', {
    method: 'avalanche',
    payment: '100',
    cards: JSON.stringify([{ name: 'Card', balance: '1000', apr: '12', minimum: '25' }]),
  })
  assert.equal(omitted.ok, true)
  assert.equal(omitted.result.raw.utilization, null)
  assert.equal(omitted.result.stats.some((stat) => stat.label === 'Credit utilization'), false)

  const bad = run('creditcard', {
    method: 'avalanche',
    payment: '100',
    cards: JSON.stringify([{ name: 'Card', balance: '1000', apr: '12', minimum: '25', limit: '0' }]),
  })
  assert.equal(bad.ok, false)
  assert.match(bad.fieldErrors['cards-0-limit'], /greater than zero/i)

  const over = run('creditcard', {
    method: 'avalanche',
    payment: '200',
    cards: JSON.stringify([{ name: 'Card', balance: '1200', apr: '12', minimum: '40', limit: '1000' }]),
  })
  assert.equal(over.ok, true)
  assert.match(over.fieldErrors['cards-0-limit'], /over the credit limit/i)
  assert.ok(Math.abs(over.result.raw.utilization - 1.2) < 1e-9)

  const onlyLimit = run('creditcard', {
    method: 'avalanche',
    payment: '100',
    cards: JSON.stringify([{ name: '', balance: '', apr: '', minimum: '', limit: '1000' }]),
  })
  assert.equal(onlyLimit.ok, false)
  assert.equal(onlyLimit.fieldErrors['cards-0-balance'], 'Enter a number')

  const shared = JSON.stringify([{ name: 'Visa', balance: '2500', limit: '10000', apr: '20', minimum: '75' }])
  const listed = run('creditcard', { view: 'cards', cards: shared })
  const payoff = run('creditcard', { view: 'methods', method: 'avalanche', payment: '200', cards: shared })
  const mirrored = run('creditcard', { view: 'utilization', cards: shared })
  assert.equal(listed.ok, true)
  assert.equal(listed.result.raw.balance, 2500)
  assert.equal(payoff.ok, true)
  assert.deepEqual(payoff.result.raw.order, ['Visa'])
  assert.ok(Math.abs(mirrored.result.raw.utilization - 0.25) < 1e-9)
})

test('debt-to-income adds passive income to wages', () => {
  const wages = run('dti', {
    wages: '5000',
    passiveMode: 'none',
    housing: '1800',
    auto: '400',
    cards: '150',
    student: '200',
    other: '0',
  })
  assert.equal(wages.ok, true)
  assert.ok(Math.abs(wages.result.raw.debts - 2550) < 0.01)
  assert.ok(Math.abs(wages.result.raw.ratio - 2550 / 5000) < 0.0001)
  assert.equal(wages.result.raw.passive, 0)

  const rental = run('dti', {
    wages: '5000',
    passiveMode: 'add',
    passive: JSON.stringify([
      { source: 'Rental income', amount: '1000', comment: 'Duplex' },
      { source: 'Dividends', amount: '200', comment: '' },
    ]),
    housing: '1800',
    auto: '400',
    cards: '150',
    student: '200',
    other: '0',
  })
  assert.equal(rental.ok, true)
  assert.ok(Math.abs(rental.result.raw.income - 6200) < 0.01)
  assert.ok(Math.abs(rental.result.raw.passive - 1200) < 0.01)
  assert.ok(Math.abs(rental.result.raw.ratio - 2550 / 6200) < 0.0001)
  assert.ok(rental.result.raw.ratio < wages.result.raw.ratio)
  assert.equal(rental.result.schedule.rows[1].line, 'Rental income · Duplex')
  assert.equal(rental.result.schedule.rows[2].line, 'Dividends')
  assert.match(rental.result.formula.join('\n'), /Rental income · Duplex/)

  const legacy = run('dti', {
    wages: '5000',
    passiveMode: 'add',
    passive: JSON.stringify([{ kind: 'interest', amount: '40', comment: '' }]),
    housing: '0',
    auto: '0',
    cards: '0',
    student: '0',
  })
  assert.equal(legacy.result.schedule.rows[1].line, 'Interest')

  const longNote = run('dti', {
    wages: '5000',
    passiveMode: 'add',
    passive: JSON.stringify([{ source: 'Rent', amount: '100', comment: 'x'.repeat(81) }]),
    housing: '0',
    auto: '0',
    cards: '0',
    student: '0',
  })
  assert.equal(longNote.ok, false)
  assert.match(longNote.fieldErrors['passive-0-comment'], /80/)

  const noted = run('dti', {
    wages: '5000',
    passiveMode: 'none',
    housing: '1800',
    auto: '0',
    cards: '0',
    student: '0',
    others: JSON.stringify([
      { comment: 'Medical', amount: '80' },
      { comment: '', amount: '' },
    ]),
  })
  assert.equal(noted.ok, true)
  assert.ok(Math.abs(noted.result.raw.debts - 1880) < 0.01)
  assert.equal(noted.result.schedule.rows.some((row) => row.line === 'Medical'), true)
  assert.equal(noted.fieldErrors['others-1-amount'], undefined)

  const mortgage = { ...getCalculator('mortgage').defaults, price: '500000', down: '100000' }
  setProgramContext({ mortgage }, { mortgage: 5 })
  const copied = run('dti', { wages: '8000', housing: '1800', auto: '0', cards: '0', student: '0' })
  const mortgageResult = run('mortgage', mortgage)
  assert.equal(copied.ok, true)
  assert.ok(Math.abs(copied.result.raw.housing - mortgageResult.result.raw.monthlyHousing) < 0.02)
  assert.match(copied.result.schedule.rows.map((row) => row.line).join('\n'), /Housing · Mortgage/)

  const typed = run('dti', {
    wages: '8000',
    housing: '2000',
    housingCustom: '1',
    auto: '0',
    cards: '0',
    student: '0',
  })
  assert.ok(Math.abs(typed.result.raw.housing - 2000) < 0.01)
  assert.match(typed.result.formula.join('\n'), /Mortgage has/)
  assert.match(typed.result.formula.join('\n'), /used here instead/)
  setProgramContext(null)
})

test('exchange converts through USD and lists the other currencies', () => {
  setExchangeRates({
    status: 'ready',
    date: '2026-10-18',
    rates: { USD: 1, EUR: 0.9, JPY: 150, GBP: 0.75 },
    currencies: [
      { code: 'EUR', name: 'Euro' },
      { code: 'GBP', name: 'British Pound' },
      { code: 'JPY', name: 'Japanese Yen' },
      { code: 'USD', name: 'US Dollar' },
    ],
    fetchedAt: Date.now(),
  })

  const euros = run('exchange', { amount: '100', from: 'USD', to: 'EUR', query: '' })
  assert.equal(euros.ok, true)
  assert.ok(Math.abs(euros.result.raw.converted - 90) < 0.001)
  assert.equal(euros.result.raw.listed, 3)
  assert.match(euros.result.schedule.rows[0].pair, /Euro/)
  assert.equal(euros.result.all.rows[0].currency, 'Euro · EUR')

  const yen = run('exchange', { amount: '100', from: 'EUR', to: 'JPY', query: '' })
  assert.equal(yen.ok, true)
  assert.ok(Math.abs(yen.result.raw.converted - (100 * 150) / 0.9) < 0.001)

  const filtered = run('exchange', { amount: '100', from: 'USD', to: 'EUR', query: 'yen' })
  assert.equal(filtered.ok, true)
  assert.equal(filtered.result.raw.listed, 1)
  assert.match(filtered.result.all.rows[0].currency, /JPY/)
})

test('subscriptions price the catalog and copy into pay and savings', () => {
  const both = run('subscriptions')
  assert.equal(both.ok, true)
  assert.equal(both.result.raw.monthly, 29)
  assert.equal(both.result.raw.count, 2)
  assert.equal(both.result.schedule.rows[0].service, 'YouTube Premium')
  assert.equal(both.result.schedule.rows[0].monthly, '$16.00')
  assert.equal(both.result.all.rows.length, 40)
  assert.equal(both.result.all.rows.find((row) => row.service === 'Video · YouTube Premium').price, '$16.00')

  const student = run('subscriptions', {
    discount: 'student',
    services: JSON.stringify([
      { service: 'spotify', name: '', price: '' },
      { service: 'youtube', name: '', price: '' },
      { service: 'hulu', name: '', price: '' },
    ]),
  })
  assert.ok(Math.abs(student.result.raw.monthly - (6.99 + 16 + 1.99)) < 0.001)
  assert.equal(student.result.schedule.rows[1].note.includes('Full price'), true)

  const military = run('subscriptions', {
    discount: 'military',
    services: JSON.stringify([{ service: 'peacock', name: '', price: '' }]),
  })
  assert.equal(military.result.raw.monthly, 6.99)

  const responder = run('subscriptions', {
    discount: 'responder',
    services: JSON.stringify([
      { service: 'peacock', name: '', price: '' },
      { service: 'youtubetv', name: '', price: '' },
      { service: 'spotify', name: '', price: '' },
      { service: 'foxnation', name: '', price: '' },
    ]),
  })
  assert.ok(Math.abs(responder.result.raw.monthly - (7.99 + 67.99 + 13 + 0)) < 0.001)
  assert.equal(responder.result.schedule.rows[2].note.includes('Full price'), true)
  assert.equal(responder.result.schedule.rows[3].note.includes('First year free'), true)
  assert.equal(responder.result.all.rows.find((row) => row.service === 'Video · Peacock').price, '$7.99')

  const annual = run('subscriptions', {
    billing: 'annual',
    services: JSON.stringify([{ service: 'appletv', name: '', price: '' }]),
  })
  assert.ok(Math.abs(annual.result.raw.monthly - 119 / 12) < 0.001)

  const custom = run('subscriptions', {
    services: JSON.stringify([
      { service: 'custom', name: 'Patreon', price: '5' },
      { service: 'custom', name: '', price: '' },
    ]),
  })
  assert.equal(custom.result.raw.monthly, 5)
  assert.equal(custom.result.raw.count, 1)

  const edited = run('subscriptions', {
    services: JSON.stringify([
      { service: 'youtube', name: '', price: '10', comment: 'Shared plan' },
      { service: 'spotify', name: '', price: '', comment: '' },
    ]),
  })
  assert.equal(edited.result.raw.monthly, 23)
  assert.equal(edited.result.schedule.rows[0].note, 'Shared plan')
  assert.equal(edited.result.schedule.rows[0].monthly, '$10.00')
  assert.equal(edited.result.schedule.rows[1].monthly, '$13.00')

  const noted = run('subscriptions', {
    services: JSON.stringify([{ service: 'custom', name: 'News', price: '4', comment: 'Weekend paper' }]),
  })
  assert.equal(noted.result.schedule.rows[0].note, 'Weekend paper')

  setProgramContext(null)
  const untouched = run('dti', { subscriptions: '25', housing: '0', auto: '0', cards: '0', student: '0' })
  assert.equal(untouched.result.raw.subscriptions, 25)
  assert.ok(Math.abs(untouched.result.raw.debts - 25) < 0.001)

  setProgramContext({
    subscriptions: {
      ...getCalculator('subscriptions').defaults,
      discount: 'military',
      services: JSON.stringify([{ service: 'peacock', name: '', price: '' }]),
    },
  })
  const filled = run('dti', {
    wages: '4000',
    housing: '0',
    auto: '0',
    cards: '0',
    student: '0',
    subscriptions: '0',
    others: JSON.stringify([{ comment: '', amount: '0' }]),
  })
  assert.equal(filled.result.raw.subscriptions, 6.99)
  assert.ok(Math.abs(filled.result.raw.debts - 6.99) < 0.001)
  assert.match(filled.result.formula.join('\n'), /from Subscriptions/)

  const changed = run('dti', {
    wages: '4000',
    housing: '0',
    auto: '0',
    cards: '0',
    student: '0',
    subscriptions: '12',
    subscriptionsCustom: '1',
    others: JSON.stringify([{ comment: '', amount: '0' }]),
  })
  assert.equal(changed.result.raw.subscriptions, 12)
  assert.match(changed.result.formula.join('\n'), /Your amount is used here instead|This amount is used here instead/)

  const saved = run('savings')
  assert.equal(saved.result.stats.some((stat) => stat.label === 'Subscriptions'), true)
  setProgramContext(null)
  assert.equal(run('savings').result.stats.some((stat) => stat.label === 'Subscriptions'), false)
})

test('calculator respects precedence and rejects division by zero', () => {
  assert.equal(run('calc', { expression: '2+3*4' }).result.raw.value, 14)
  assert.equal(run('calc', { expression: '(2+3)*4' }).result.raw.value, 20)
  assert.equal(run('calc', { expression: '200*10%' }).result.raw.value, 20)
  assert.equal(run('calc', { expression: '40*25+5*37.5' }).result.raw.value, 1187.5)
  assert.equal(run('calc', { expression: '10/0' }).ok, false)
  assert.equal(run('calc').ok, true)
})

test('scientific calculator handles trig, powers, roots, and factorials', () => {
  const sine = run('scientific', { angle: 'deg', expression: 'sin(30)' })
  assert.equal(sine.ok, true)
  assert.ok(Math.abs(sine.result.raw.value - 0.5) < 1e-10)

  const turn = run('scientific', { angle: 'rad', expression: 'sin(pi/2)' })
  assert.ok(Math.abs(turn.result.raw.value - 1) < 1e-10)

  const power = run('scientific', { expression: '2^10+5!' })
  assert.equal(power.result.raw.value, 1024 + 120)

  const logs = run('scientific', { expression: 'log(1000)*ln(e)' })
  assert.ok(Math.abs(logs.result.raw.value - 3) < 1e-10)

  const root = run('scientific', { expression: 'sqrt(2)^2' })
  assert.ok(Math.abs(root.result.raw.value - 2) < 1e-9)

  const inverse = run('scientific', { angle: 'deg', expression: 'asin(1)' })
  assert.ok(Math.abs(inverse.result.raw.value - 90) < 1e-8)

  assert.equal(run('scientific', { expression: 'log(0)' }).ok, false)
  assert.equal(run('scientific').ok, true)
})

test('percentage totals a share of hourly, weekly, biweekly, monthly, or annual income', () => {
  const annual = run('percent')
  assert.equal(annual.ok, true)
  assert.equal(annual.result.raw.percent, 20)
  assert.equal(annual.result.raw.perYear, 1)
  assert.equal(annual.result.raw.annualShare, 16000)
  assert.equal(annual.result.raw.remaining, 64000)
  assert.equal(annual.result.headline.label, 'Annual total')
  assert.equal(annual.result.headline.value, '$16,000.00')
  assert.equal(annual.result.schedule.rows.find((row) => row.percent.includes('20')).percent, '20% · you')
  assert.equal(annual.result.schedule.columns.some((column) => column.key === 'pay'), false)

  const monthly = run('percent', { income: '6000', paid: 'monthly', percent: '30' })
  assert.equal(monthly.result.raw.paycheckShare, 1800)
  assert.equal(monthly.result.raw.annualShare, 21600)
  assert.equal(monthly.result.headline.value, '$21,600.00')
  assert.equal(monthly.result.schedule.rows.find((row) => row.percent.includes('30')).pay, '$1,800.00')

  const weekly = run('percent', { income: '1000', paid: 'weekly', percent: '10' })
  assert.equal(weekly.result.raw.paycheckShare, 100)
  assert.equal(weekly.result.raw.annualShare, 5200)
  assert.equal(weekly.result.raw.perYear, 52)

  const biweekly = run('percent', { income: '2000', paid: 'biweekly', percent: '10' })
  assert.equal(biweekly.result.raw.paycheckShare, 200)
  assert.equal(biweekly.result.raw.annualShare, 5200)
  assert.equal(biweekly.result.raw.perYear, 26)

  const hourly = run('percent', { income: '25', paid: 'hourly', hours: '40', weeks: '52', percent: '20' })
  assert.equal(hourly.result.raw.paycheckShare, 5)
  assert.equal(hourly.result.raw.weeklyShare, 200)
  assert.equal(hourly.result.raw.annualShare, 10400)
  assert.equal(hourly.result.raw.perYear, 2080)
  assert.equal(hourly.result.headline.value, '$10,400.00')
  assert.equal(hourly.result.headline.detail, '20% of $25.00 an hour')
  assert.equal(hourly.result.schedule.rows.find((row) => row.percent.includes('20')).pay, '$5.00')
  assert.equal(hourly.result.schedule.columns.some((column) => column.label === 'Hourly'), true)

  const shortYear = run('percent', { income: '25', paid: 'hourly', hours: '20', weeks: '26', percent: '10' })
  assert.equal(shortYear.result.raw.paycheckShare, 2.5)
  assert.equal(shortYear.result.raw.weeklyShare, 50)
  assert.equal(shortYear.result.raw.annualShare, 1300)

  assert.equal(run('percent', { paid: 'hourly', hours: '0' }).ok, false)
  assert.match(run('percent', { paid: 'hourly', hours: '' }).fieldErrors.hours, /number/i)

  const none = run('percent', { percent: '0' })
  assert.equal(none.ok, true)
  assert.equal(none.result.raw.annualShare, 0)
  assert.equal(none.result.raw.remaining, 80000)

  const empty = run('percent', { income: '' })
  assert.equal(empty.ok, false)
  assert.match(empty.fieldErrors.income, /number/i)
})

test('blank inputs clear amounts in every category', () => {
  const inputs = blankInputs()
  assert.equal(Object.keys(inputs).length, calculators.length)
  for (const calc of calculators) {
    const values = inputs[calc.id]
    for (const field of calc.fields) {
      if (field.kind === 'number' || field.kind === 'slider' || field.kind === 'text' || field.kind === 'keypad') {
        assert.equal(values[field.key], '', `${calc.id}.${field.key}`)
      }
      if (field.kind === 'span') {
        for (const part of field.parts) assert.equal(values[part.key], '', `${calc.id}.${part.key}`)
      }
      if (field.kind === 'segment' || field.kind === 'select' || field.kind === 'combo') {
        assert.equal(values[field.key], calc.defaults[field.key], `${calc.id}.${field.key}`)
      }
    }
  }
  const cards = JSON.parse(inputs.creditcard.cards)
  assert.equal(cards[0].balance, '')
  assert.equal(cards[0].apr, '')
  assert.equal(cards[0].minimum, '')
  const items = JSON.parse(inputs.salestax.items)
  assert.equal(items[0].price, '')
  assert.equal(items[0].quantity, '')
  assert.equal(inputs.mortgage.price, '')
})

test('diminishing balance applies a fixed rate to the capital left', () => {
  const five = run('diminish', { cost: '30000', rate: '20', years: '5', months: '0', days: '0', salvage: '0' })
  assert.equal(five.ok, true)
  assert.ok(Math.abs(five.result.raw.remaining - 30000 * 0.8 ** 5) < 0.01)
  assert.equal(five.result.schedule.rows.length, 5)
  assert.equal(five.result.schedule.rows[0].depreciation, '$6,000.00')
  assert.equal(five.result.schedule.rows[0].closing, '$24,000.00')
  assert.equal(five.result.schedule.rows[4].closing, '$9,830.40')

  const floor = run('diminish', { cost: '30000', rate: '20', years: '5', salvage: '10000' })
  assert.equal(floor.ok, true)
  assert.ok(Math.abs(floor.result.raw.remaining - 10000) < 0.01)
  assert.equal(floor.result.schedule.rows[4].closing, '$10,000.00')

  const partial = run('diminish', { cost: '30000', rate: '20', years: '2', months: '6', days: '0', salvage: '0' })
  assert.equal(partial.ok, true)
  assert.ok(Math.abs(partial.result.raw.remaining - 30000 * 0.8 ** 2.5) < 0.01)
  assert.equal(partial.result.schedule.rows[2].period, '6 months')

  const tooHigh = run('diminish', { cost: '30000', rate: '20', years: '5', salvage: '40000' })
  assert.match(tooHigh.fieldErrors.salvage, /cannot be more/)
})

test('diminishing balance uses the usual rate for an asset, or a custom rate', () => {
  const computer = run('diminish', { asset: 'technology', cost: '5000', rate: '1', years: '1', months: '0', days: '0', salvage: '0' })
  assert.equal(computer.ok, true)
  assert.equal(computer.result.raw.rate, 40)
  assert.ok(Math.abs(computer.result.raw.remaining - 3000) < 0.01)
  assert.match(computer.result.formula.join('\n'), /200% ÷ 5/)

  const furniture = run('diminish', { asset: 'furniture', cost: '7000', years: '1', salvage: '0' })
  assert.equal(furniture.result.raw.rate, 28.57)
  assert.ok(Math.abs(furniture.result.raw.remaining - 7000 * (1 - 0.2857)) < 0.01)
  assert.match(furniture.result.formula.join('\n'), /200% ÷ 7/)

  const clothing = run('diminish', { asset: 'clothing', cost: '100', years: '1', salvage: '0' })
  assert.equal(clothing.result.raw.rate, 40)
  assert.match(clothing.result.formula.join('\n'), /3 to 8/)

  const land = run('diminish', { asset: 'land', cost: '10000', years: '1', salvage: '0' })
  assert.equal(land.result.raw.rate, 10)
  assert.ok(Math.abs(land.result.raw.remaining - 9000) < 0.01)
  assert.match(land.result.formula.join('\n'), /150% ÷ 15/)

  const custom = run('diminish', { asset: 'custom', cost: '100', rate: '15', years: '1', salvage: '0' })
  assert.equal(custom.ok, true)
  assert.equal(custom.result.raw.rate, 15)
  assert.ok(Math.abs(custom.result.raw.remaining - 85) < 0.01)
  assert.match(custom.result.formula.join('\n'), /rate you entered/)
})

test('default scenarios all calculate', () => {
  setExchangeRates({
    status: 'ready',
    date: '2026-10-18',
    rates: { USD: 1, EUR: 0.9, JPY: 150, GBP: 0.75 },
    currencies: [
      { code: 'EUR', name: 'Euro' },
      { code: 'GBP', name: 'British Pound' },
      { code: 'JPY', name: 'Japanese Yen' },
      { code: 'USD', name: 'US Dollar' },
    ],
    fetchedAt: Date.now(),
  })
  setProgramContext(null)
  for (const id of ['compound', 'return', 'mortgage', 'creditcard', 'dti', 'rent', 'salestax', 'subscriptions', 'savings', 'percent', 'diminish', 'networth', 'exchange', 'scientific', 'calc']) {
    const result = run(id)
    assert.equal(result.ok, true, id)
    assert.ok(result.result.headline.value)
    assert.ok(result.result.schedule.rows.length > 0)
  }
})

test('an empty optional number is treated as zero', () => {
  const filled = run('mortgage', { extra: '0' })
  const blank = run('mortgage', { extra: '' })
  assert.equal(blank.ok, true)
  assert.equal(blank.result.raw.monthlyPayment, filled.result.raw.monthlyPayment)

  const partialTerm = run('mortgage', { annualRate: '0', years: '', months: '12', days: '', extra: '', tax: '0', insurance: '0', hoa: '0' })
  assert.equal(partialTerm.ok, true)
  assert.equal(partialTerm.result.raw.payoffMonths, 12)

  const price = run('mortgage', { price: '' })
  assert.equal(price.ok, false)
  assert.equal(price.fieldErrors.price, 'Enter a number')

  const goal = run('savings', { goal: '' })
  assert.equal(goal.ok, false)
  assert.equal(goal.fieldErrors.goal, 'Enter a number')

  setProgramContext(null)
  const named = run('networth', { entries: JSON.stringify([{ kind: 'asset', name: 'Checking', amount: '' }]) })
  assert.equal(named.ok, true)
  assert.equal(named.result.schedule.rows[0].item, 'Nothing counted yet')

  const card = run('creditcard', {
    method: 'avalanche',
    payment: '100',
    cards: JSON.stringify([{ name: 'Card', balance: '1000', apr: '', minimum: '' }]),
  })
  assert.equal(card.ok, true)
  assert.match(card.fieldErrors['cards-0-minimum'], /higher/i)

  const passive = run('dti', {
    passiveMode: 'add',
    passive: JSON.stringify([{ source: '', amount: '' }]),
  })
  assert.equal(passive.ok, true)
  assert.equal(passive.result.raw.passive, 0)
})

test('loans and debts show an empirical suggested payment', () => {
  const mortgage = run('mortgage', {
    price: '320000', down: '64000', annualRate: '0', years: '15', months: '0', days: '0', tax: '0', insurance: '0', hoa: '0', extra: '0',
  })
  const principal = 256000 / 180
  assert.ok(Math.abs(mortgage.result.raw.suggestedPayment - principal * 13 / 12) < 0.01)

  const longer = run('mortgage')
  assert.ok(longer.result.raw.suggestedPayment > longer.result.raw.monthlyHousing)

  const dti = run('dti')
  assert.ok(Math.abs(dti.result.raw.suggestedDebt - 6500 * 0.36) < 0.001)
  assert.ok(Math.abs(dti.result.raw.suggestedHousing - 6500 * 0.28) < 0.001)
})
