import {
  addMonths,
  formatDuration,
  formatMonthYear,
  money,
  parseLooseNumber,
  percentNumber,
  plain,
  sig,
} from './format.js'
import { amortize, monthsToGoal, paymentForTarget, payOffCards, projectCompound, projectMonthly } from './simulate.js'
import { quoteSubscription, subscriptionById, subscriptionCatalog } from './subscriptions.js'

const amountMax = { max: 1e12, maxMessage: 'Enter a smaller amount' }
const TERM_HINT = 'Years, months, and days are added together. 30 days count as one month.'

// Declining-balance rate = declining percent ÷ recovery period. Personal property
// in the 3-, 5-, 7-, and 10-year classes uses 200%. 15-year property uses 150%.
// IRS Publication 946 (2025). Clothing has no class life; 5 years is the middle
// of the usual 3-to-8-year life for clothes.
const DIMINISH_TYPES = [
  {
    value: 'technology',
    label: 'Technology',
    rate: '40',
    note: 'Computers and similar technology are 5-year property. The rate is 200% ÷ 5 years.',
  },
  {
    value: 'clothing',
    label: 'Clothing',
    rate: '40',
    note: 'Clothes are commonly kept 3 to 8 years. Five years is the middle, so the rate is 200% ÷ 5. Everyday clothing is not a tax deduction.',
  },
  {
    value: 'vehicles',
    label: 'Vehicles',
    rate: '40',
    note: 'Automobiles and light trucks are 5-year property. The rate is 200% ÷ 5 years.',
  },
  {
    value: 'furniture',
    label: 'Furniture',
    rate: '28.57',
    note: 'Office furniture and fixtures are 7-year property. The rate is 200% ÷ 7 years.',
  },
  {
    value: 'appliances',
    label: 'Appliances',
    rate: '40',
    note: 'Appliances used in a residential rental are 5-year property. The rate is 200% ÷ 5 years.',
  },
  {
    value: 'equipment',
    label: 'Equipment',
    rate: '28.57',
    note: 'Tools, machines, and other property with no class of its own are 7-year property. The rate is 200% ÷ 7 years.',
  },
  {
    value: 'land',
    label: 'Land improvements',
    rate: '10',
    note: 'Fences, sidewalks, and landscaping are 15-year property. That class uses 150% ÷ 15 years.',
  },
  {
    value: 'custom',
    label: 'Custom',
    note: 'Enter a rate when the asset is not listed.',
  },
]

function diminishType(asset) {
  return DIMINISH_TYPES.find((item) => item.value === asset) || DIMINISH_TYPES[DIMINISH_TYPES.length - 1]
}

export function diminishPresetRate(asset) {
  const type = DIMINISH_TYPES.find((item) => item.value === asset)
  if (!type || type.value === 'custom') return null
  return type.rate
}

function termField(key, label, keys, extra = {}) {
  const [years, months, days] = keys
  return {
    key,
    label,
    kind: 'span',
    required: true,
    hint: TERM_HINT,
    parts: [
      { key: years, label: 'Years', max: 100 },
      { key: months, label: 'Months', max: 1200 },
      { key: days, label: 'Days', max: 36600 },
    ],
    ...extra,
  }
}

// Statewide rates as of January 1, 2026. California, Utah, and Virginia include
// the local add-on that is charged everywhere in the state.
const stateSalesTax = [
  ['AL', 'Alabama', 4],
  ['AK', 'Alaska', 0],
  ['AZ', 'Arizona', 5.6],
  ['AR', 'Arkansas', 6.5],
  ['CA', 'California', 7.25],
  ['CO', 'Colorado', 2.9],
  ['CT', 'Connecticut', 6.35],
  ['DE', 'Delaware', 0],
  ['FL', 'Florida', 6],
  ['GA', 'Georgia', 4],
  ['HI', 'Hawaii', 4],
  ['ID', 'Idaho', 6],
  ['IL', 'Illinois', 6.25],
  ['IN', 'Indiana', 7],
  ['IA', 'Iowa', 6],
  ['KS', 'Kansas', 6.5],
  ['KY', 'Kentucky', 6],
  ['LA', 'Louisiana', 5],
  ['ME', 'Maine', 5.5],
  ['MD', 'Maryland', 6],
  ['MA', 'Massachusetts', 6.25],
  ['MI', 'Michigan', 6],
  ['MN', 'Minnesota', 6.875],
  ['MS', 'Mississippi', 7],
  ['MO', 'Missouri', 4.225],
  ['MT', 'Montana', 0],
  ['NE', 'Nebraska', 5.5],
  ['NV', 'Nevada', 6.85],
  ['NH', 'New Hampshire', 0],
  ['NJ', 'New Jersey', 6.625],
  ['NM', 'New Mexico', 4.875],
  ['NY', 'New York', 4],
  ['NC', 'North Carolina', 4.75],
  ['ND', 'North Dakota', 5],
  ['OH', 'Ohio', 5.75],
  ['OK', 'Oklahoma', 4.5],
  ['OR', 'Oregon', 0],
  ['PA', 'Pennsylvania', 6],
  ['RI', 'Rhode Island', 7],
  ['SC', 'South Carolina', 6],
  ['SD', 'South Dakota', 4.2],
  ['TN', 'Tennessee', 7],
  ['TX', 'Texas', 6.25],
  ['UT', 'Utah', 6.1],
  ['VT', 'Vermont', 6],
  ['VA', 'Virginia', 5.3],
  ['WA', 'Washington', 6.5],
  ['WV', 'West Virginia', 6],
  ['WI', 'Wisconsin', 5],
  ['WY', 'Wyoming', 4],
].map(([code, name, rate]) => ({ code, name, rate }))

const stateOptions = stateSalesTax.map((state) => ({
  value: state.code,
  label: `${state.name} · ${formatRate(state.rate)}`,
}))

function formatRate(percent) {
  return `${Math.round(percent * 1000) / 1000}%`
}

export const MAX_SALE_ITEMS = 12

const defaultSaleItem = { comment: '', price: '49.99', quantity: '1' }

export function parseSaleItems(raw) {
  let parsed = null
  if (typeof raw === 'string' && raw.trim()) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
  }
  const source = Array.isArray(parsed) && parsed.length ? parsed : [defaultSaleItem]
  return source.slice(0, MAX_SALE_ITEMS).map((item) => ({
    comment: typeof item?.comment === 'string' ? item.comment : '',
    price: typeof item?.price === 'string' ? item.price : item?.price == null ? '' : String(item.price),
    quantity: typeof item?.quantity === 'string' ? item.quantity : item?.quantity == null ? '1' : String(item.quantity),
  }))
}

export function parseLines(raw, fallback) {
  const blank = fallback || { amount: '' }
  let parsed = null
  if (typeof raw === 'string' && raw.trim()) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
  }
  const source = Array.isArray(parsed) && parsed.length ? parsed : [{ ...blank }]
  return source.slice(0, 12).map((item) => {
    const next = {}
    for (const key of Object.keys(blank)) {
      const value = item?.[key]
      next[key] = typeof value === 'string' ? value : value == null ? String(blank[key] ?? '') : String(value)
    }
    return next
  })
}

const passiveKindLabels = {
  rent: 'Rental income',
  dividends: 'Dividends',
  interest: 'Interest',
  royalties: 'Royalties',
  pension: 'Pension',
  other: 'Other',
}

const passiveBlank = { source: '', amount: '', comment: '' }

export function normalizePassiveSources(raw) {
  let rows
  try {
    rows = JSON.parse(raw)
  } catch {
    return raw
  }
  if (!Array.isArray(rows)) return raw
  const next = rows.map((row) => {
    const typed = typeof row?.source === 'string' ? row.source : ''
    return {
      source: typed.trim() ? typed : (passiveKindLabels[row?.kind] || ''),
      amount: typeof row?.amount === 'string' ? row.amount : row?.amount == null ? '' : String(row.amount),
      comment: typeof row?.comment === 'string' ? row.comment : '',
    }
  })
  return JSON.stringify(next.length ? next : [{ ...passiveBlank }])
}

const otherBlank = { comment: '', amount: '' }

const worthBlank = { kind: 'asset', name: '', amount: '' }

const defaultOthers = [{ comment: '', amount: '0' }]

const cardBlank = { name: '', balance: '', limit: '', apr: '', minimum: '' }

let programInputs = null
let programEditedAt = {}

export function setProgramContext(inputs, editedAt = {}) {
  programInputs = inputs
  programEditedAt = editedAt || {}
}

function spanLength(source, defaults, parts) {
  const read = (key) => {
    const raw = source?.[key]
    const n = parseLooseNumber(raw === undefined || raw === '' ? defaults[key] : raw)
    return n === null ? 0 : n
  }
  return read(parts[0]) * 12 + read(parts[1]) + read(parts[2]) / 30
}

function inputsDiffer(id) {
  const saved = programInputs?.[id]
  if (!saved) return false
  const calc = getCalculator(id)
  return calc.fields.some((field) => {
    if (field.kind === 'span') {
      const parts = field.parts.map((part) => part.key)
      const changed = parts.some((key) => typeof saved[key] === 'string' && saved[key] !== calc.defaults[key])
      if (!changed) return false
      return Math.abs(spanLength(saved, calc.defaults, parts) - spanLength(calc.defaults, calc.defaults, parts)) > 1e-6
    }
    return typeof saved[field.key] === 'string' && saved[field.key] !== calc.defaults[field.key]
  })
}

export function subscriptionLink() {
  if (!inputsDiffer('subscriptions')) return null
  const saved = programInputs?.subscriptions
  if (!saved) return null
  const outcome = computeSubscriptions(saved)
  if (!outcome.ok) return null
  return { monthly: outcome.result.raw.monthly }
}

function pickOpened(ids) {
  const rows = []
  for (const id of ids) {
    const item = openedCalculator(id)
    if (item) rows.push({ id, item, at: programEditedAt?.[id] || 0 })
  }
  if (!rows.length) return null
  rows.sort((a, b) => b.at - a.at)
  return rows[0]
}

function cardMonthly(opened) {
  if (opened.saved.method === 'minimums') {
    return parseLines(opened.saved.cards, cardBlank).reduce((sum, row) => {
      const amount = parseLooseNumber(row.minimum)
      return sum + (amount > 0 ? amount : 0)
    }, 0)
  }
  const amount = parseLooseNumber(opened.saved.payment)
  return amount > 0 ? amount : 0
}

function dtiCarrySource(key) {
  if (key === 'housing') {
    const picked = pickOpened(['mortgage', 'rent'])
    if (!picked) return null
    const amount = picked.item.outcome.result.raw.monthlyHousing
    return amount > 0 ? { amount, from: picked.id === 'mortgage' ? 'Mortgage' : 'Rent' } : null
  }
  if (key === 'cards') {
    const picked = pickOpened(['creditcard'])
    if (!picked) return null
    const amount = cardMonthly(picked.item)
    return amount > 0 ? { amount, from: 'Credit card' } : null
  }
  if (key === 'subscriptions') {
    const link = subscriptionLink()
    if (!link || !(link.monthly > 0)) return null
    return { amount: link.monthly, from: 'Subscriptions' }
  }
  return null
}

function carriedAmount(amount) {
  return String(Math.round(amount * 100) / 100)
}

export function noteDtiEdit(values, key, raw) {
  const source = dtiCarrySource(key)
  const typed = parseLooseNumber(raw)
  if (source && typed !== null && Math.abs(typed - source.amount) < 0.005) {
    values[`${key}Custom`] = ''
    return
  }
  const fallback = getCalculator('dti').defaults[key]
  values[`${key}Custom`] = !source && String(raw) === String(fallback ?? '') ? '' : '1'
}

function dtiCarryState(values, key) {
  const source = dtiCarrySource(key)
  if (!source) return { source: null, carried: false, reminded: false }
  if (values[`${key}Custom`] === '1') return { source, carried: false, reminded: true }
  const stored = values[key]
  const fallback = getCalculator('dti').defaults[key]
  const typed = parseLooseNumber(stored)
  const blank = stored === undefined || stored === null || String(stored).trim() === ''
  const matchesSource = typed !== null && Math.abs(typed - source.amount) < 0.005
  const matchesDefault = String(stored ?? '') === String(fallback ?? '')
  if (blank || matchesDefault || matchesSource) return { source, carried: true, reminded: false }
  return { source, carried: false, reminded: true }
}

function carriedField(key, label, hint) {
  return {
    key,
    label,
    kind: 'number',
    prefix: '$',
    min: 0,
    ...amountMax,
    displayValue: (values) => {
      const state = dtiCarryState(values, key)
      if (!state.carried) return null
      return carriedAmount(state.source.amount)
    },
    hint: (values) => {
      const state = dtiCarryState(values, key)
      if (!state.source) return hint
      if (state.reminded) return `This was filled from ${state.source.from}. Your amount is used here instead.`
      return `Filled from ${state.source.from}.`
    },
  }
}

function applyCarry(values, key, numbers) {
  const state = dtiCarryState(values, key)
  if (state.carried) numbers[key] = state.source.amount
  if (!state.source) return { from: '', carried: false, reminded: false, linked: 0 }
  return { from: state.source.from, carried: state.carried, reminded: state.reminded, linked: state.source.amount }
}

function carryLine(label, amount, carry) {
  if (carry.carried) return `${label} = ${money(amount)} from ${carry.from}`
  if (carry.reminded) return `${label} = ${money(amount)}. ${carry.from} has ${money(carry.linked)}. This amount is used here instead.`
  return `${label} = ${money(amount)}`
}

function subscriptionStat() {
  const link = subscriptionLink()
  if (!link) return []
  return [{ label: 'Subscriptions', value: money(link.monthly), tone: 'negative' }]
}

function subscriptionFormula() {
  const link = subscriptionLink()
  if (!link) return []
  return [`Subscriptions = ${money(link.monthly)} a month, copied from Subscriptions.`]
}

const sampleCards = [
  { name: 'Visa', balance: '5000', limit: '15000', apr: '27', minimum: '150' },
  { name: 'Store', balance: '2000', limit: '5000', apr: '19.9', minimum: '50' },
]

const exchangeState = {
  status: 'loading',
  date: '',
  rates: {},
  currencies: [],
  error: '',
  fetchedAt: 0,
}

export function exchangeOptions() {
  if (!exchangeState.currencies.length) {
    return [
      { value: 'USD', label: 'US Dollar · USD' },
      { value: 'EUR', label: 'Euro · EUR' },
    ]
  }
  return exchangeState.currencies.map((currency) => ({
    value: currency.code,
    label: `${currency.name} · ${currency.code}`,
  }))
}

export function setExchangeRates(snapshot) {
  exchangeState.status = snapshot.status
  exchangeState.date = snapshot.date || ''
  exchangeState.rates = snapshot.rates || {}
  exchangeState.currencies = snapshot.currencies || []
  exchangeState.error = snapshot.error || ''
  exchangeState.fetchedAt = snapshot.fetchedAt || Date.now()
}

export function getExchangeState() {
  return exchangeState
}

export const calculators = [
  {
    id: 'compound',
    name: 'Compound interest',
    group: 'Growth',
    icon: 'trend',
    description: 'Future value of a starting balance plus recurring deposits.',
    defaults: {
      principal: '10000',
      annualRate: '7',
      years: '20',
      months: '0',
      days: '0',
      compounds: '12',
      contributionFrequency: 'monthly',
      contribution: '500',
    },
    examples: [
      {
        name: 'Index fund',
        values: {
          principal: '10000',
          annualRate: '7',
          years: '20',
          compounds: '12',
          contributionFrequency: 'monthly',
          contribution: '500',
        },
      },
      {
        name: 'High-yield savings',
        values: {
          principal: '5000',
          annualRate: '4',
          years: '5',
          compounds: '12',
          contributionFrequency: 'monthly',
          contribution: '200',
        },
      },
    ],
    fields: [
      { key: 'principal', label: 'Starting amount', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'annualRate', label: 'Annual rate', kind: 'number', suffix: '%', min: 0, max: 100, hint: 'Nominal annual rate.' },
      termField('time', 'Time', ['years', 'months', 'days']),
      {
        key: 'compounds',
        label: 'Compounding',
        kind: 'select',
        options: [
          { value: '1', label: 'Annually' },
          { value: '2', label: 'Semiannually' },
          { value: '4', label: 'Quarterly' },
          { value: '12', label: 'Monthly' },
          { value: '365', label: 'Daily' },
        ],
      },
      {
        key: 'contributionFrequency',
        label: 'Deposits',
        kind: 'segment',
        hint: 'Added at the end of each month or year.',
        options: [
          { value: 'monthly', label: 'Monthly' },
          { value: 'yearly', label: 'Yearly' },
          { value: 'none', label: 'None' },
        ],
      },
      {
        key: 'contribution',
        label: 'Deposit amount',
        kind: 'number',
        prefix: '$',
        min: 0,
        ...amountMax,
        showIf: (values) => values.contributionFrequency !== 'none',
      },
    ],
    compute: computeCompound,
  },
  {
    id: 'return',
    name: 'Return',
    group: 'Growth',
    icon: 'percent',
    description: 'Simple and annualized return between two values.',
    defaults: {
      initial: '8000',
      final: '12500',
      years: '5',
      months: '0',
      days: '0',
    },
    examples: [
      { name: 'Five-year gain', values: { initial: '8000', final: '12500', years: '5' } },
      { name: 'Two-year loss', values: { initial: '10000', final: '7600', years: '2' } },
    ],
    fields: [
      { key: 'initial', label: 'Starting value', kind: 'number', prefix: '$', min: 0, ...amountMax, required: true },
      { key: 'final', label: 'Ending value', kind: 'number', prefix: '$', min: 0, ...amountMax },
      termField('time', 'Time', ['years', 'months', 'days'], { hint: `Time between the two values. ${TERM_HINT}` }),
    ],
    compute: computeReturn,
  },
  {
    id: 'creditcard',
    name: 'Credit card',
    group: 'Borrowing',
    icon: 'credit',
    description: 'One set of cards, shared by the card list, a payoff method, and credit utilization.',
    defaults: {
      view: 'cards',
      method: 'avalanche',
      payment: '350',
      cards: JSON.stringify(sampleCards),
    },
    examples: [
      {
        name: 'Avalanche',
        values: { view: 'methods', method: 'avalanche', payment: '350', cards: JSON.stringify(sampleCards) },
      },
      {
        name: 'Snowball',
        values: { view: 'methods', method: 'snowball', payment: '350', cards: JSON.stringify(sampleCards) },
      },
      {
        name: 'Utilization',
        values: { view: 'utilization', cards: JSON.stringify(sampleCards) },
      },
    ],
    fields: [
      {
        key: 'view',
        label: 'View',
        kind: 'segment',
        options: [
          { value: 'cards', label: 'Credit cards' },
          { value: 'methods', label: 'Methods' },
          { value: 'utilization', label: 'Utilization' },
        ],
      },
      {
        key: 'method',
        label: 'Method',
        kind: 'segment',
        showIf: (values) => values.view === 'methods',
        options: [
          { value: 'avalanche', label: 'Avalanche' },
          { value: 'snowball', label: 'Snowball' },
          { value: 'minimums', label: 'Minimums' },
        ],
        hint: 'Avalanche sends extra money to the highest APR. Snowball sends it to the smallest balance. Minimums pay each card’s minimum and do not roll a finished card’s payment forward.',
      },
      {
        key: 'cards',
        label: 'Cards',
        kind: 'lines',
        max: 8,
        addLabel: 'Add card',
        itemNoun: 'card',
        blank: cardBlank,
        hint: (values) => values.view === 'methods'
          ? 'Same cards as Credit cards. This tab uses the balance, APR, and minimum. The credit limit stays stored for utilization.'
          : values.view === 'utilization'
            ? 'Same cards as Credit cards. Utilization is the balance divided by the credit limit. APR and minimum stay stored for the payoff.'
            : 'This list is shared with Methods and Utilization. A change here shows up on those tabs.',
        columns: [
          { key: 'name', label: 'Name', type: 'text', wide: true, placeholder: 'Optional' },
          { key: 'balance', label: 'Balance', type: 'number', prefix: '$', required: true },
          { key: 'limit', label: 'Limit', type: 'number', prefix: '$', placeholder: 'Optional', showIf: (values) => values.view !== 'methods' },
          { key: 'apr', label: 'APR', type: 'number', suffix: '%', showIf: (values) => values.view !== 'utilization' },
          { key: 'minimum', label: 'Minimum', type: 'number', prefix: '$', showIf: (values) => values.view !== 'utilization' },
        ],
      },
      {
        key: 'payment',
        label: 'Monthly payment',
        kind: 'number',
        prefix: '$',
        min: 0,
        ...amountMax,
        showIf: (values) => values.view === 'methods' && values.method !== 'minimums',
        required: true,
        hint: 'Total you send every month. Each minimum is paid first.',
      },
    ],
    compute: computeCreditCard,
  },
  {
    id: 'dti',
    name: 'Debt to income',
    group: 'Borrowing',
    icon: 'scale',
    description: 'Monthly debt payments compared with wages and any passive income.',
    defaults: {
      wages: '6500',
      passiveMode: 'none',
      passive: JSON.stringify([passiveBlank]),
      housing: '1800',
      auto: '350',
      cards: '120',
      student: '200',
      subscriptions: '0',
      others: JSON.stringify(defaultOthers),
    },
    examples: [
      {
        name: 'Wages only',
        values: {
          wages: '6500',
          passiveMode: 'none',
          housing: '1800',
          auto: '350',
          cards: '120',
          student: '200',
          others: JSON.stringify(defaultOthers),
        },
      },
      {
        name: 'With rental income',
        values: {
          wages: '6500',
          passiveMode: 'add',
          passive: JSON.stringify([{ source: 'Rental income', amount: '1200', comment: 'Duplex' }]),
          housing: '1800',
          auto: '350',
          cards: '120',
          student: '200',
          others: JSON.stringify([{ comment: 'Medical', amount: '80' }]),
        },
      },
    ],
    fields: [
      carriedField('wages', 'Wages / month', 'Gross pay before tax.'),
      {
        key: 'passiveMode',
        label: 'Passive income',
        kind: 'segment',
        options: [
          { value: 'none', label: 'None' },
          { value: 'add', label: 'Add sources' },
        ],
      },
      {
        key: 'passive',
        label: 'Sources',
        kind: 'lines',
        max: 8,
        addLabel: 'Add source',
        blank: passiveBlank,
        showIf: (values) => values.passiveMode === 'add',
        itemNoun: 'source',
        hint: 'Type each source, the same way a debt gets a comment. Monthly amounts are added to wages.',
        columns: [
          { key: 'source', label: 'Source', type: 'text', placeholder: 'Optional', spellcheck: true, wide: true, focus: true },
          { key: 'comment', label: 'Comment', type: 'text', placeholder: 'Optional', spellcheck: true },
          { key: 'amount', label: 'Monthly', type: 'number', prefix: '$' },
        ],
      },
      carriedField('housing', 'Housing / month', 'Rent or mortgage, including taxes and insurance if you pay them.'),
      carriedField('auto', 'Auto / month', ''),
      carriedField('cards', 'Credit cards / month', 'Minimum payments, not the full balance.'),
      { key: 'student', label: 'Student loans / month', kind: 'number', prefix: '$', min: 0, ...amountMax },
      carriedField('subscriptions', 'Subscriptions / month', 'Monthly total for the services you pay.'),
      {
        key: 'others',
        label: 'Other debts / month',
        kind: 'lines',
        max: 8,
        addLabel: 'Add debt',
        itemNoun: 'debt',
        blank: otherBlank,
        hint: 'Optional comment on each debt. A blank row is left out of the ratio.',
        columns: [
          { key: 'comment', label: 'Comment', type: 'text', placeholder: 'Optional', spellcheck: true, focus: true },
          { key: 'amount', label: 'Monthly', type: 'number', prefix: '$' },
        ],
      },
    ],
    compute: computeDti,
  },
  {
    id: 'mortgage',
    name: 'Mortgage',
    group: 'Borrowing',
    icon: 'home',
    description: 'Housing payment for a standard or VA loan, including principal, interest, taxes, insurance, and HOA.',
    defaults: {
      loanType: 'conventional',
      vaUse: 'first',
      vaFeeMode: 'rolled',
      price: '450000',
      down: '90000',
      annualRate: '6.5',
      years: '30',
      months: '0',
      days: '0',
      tax: '5400',
      insurance: '1800',
      hoa: '0',
      extra: '0',
    },
    examples: [
      {
        name: '30-year home',
        values: {
          price: '450000',
          down: '90000',
          annualRate: '6.5',
          years: '30',
          tax: '5400',
          insurance: '1800',
          hoa: '0',
          extra: '0',
        },
      },
      {
        name: '15-year condo',
        values: {
          price: '320000',
          down: '64000',
          annualRate: '6',
          years: '15',
          tax: '3800',
          insurance: '1400',
          hoa: '350',
          extra: '0',
        },
      },
      {
        name: 'VA loan',
        values: {
          loanType: 'va',
          vaUse: 'first',
          vaFeeMode: 'rolled',
          price: '450000',
          down: '0',
          annualRate: '6.5',
          years: '30',
          tax: '5400',
          insurance: '1800',
          hoa: '0',
          extra: '0',
        },
      },
    ],
    fields: [
      {
        key: 'loanType',
        label: 'Loan',
        kind: 'segment',
        options: [
          { value: 'conventional', label: 'Standard' },
          { value: 'va', label: 'VA' },
        ],
        hint: 'VA loans are for eligible Veterans, service members, and some surviving spouses. They allow $0 down and charge no monthly mortgage insurance.',
      },
      {
        key: 'vaUse',
        label: 'VA funding fee',
        kind: 'segment',
        showIf: (values) => values.loanType === 'va',
        options: [
          { value: 'first', label: 'First use' },
          { value: 'subsequent', label: 'Used before' },
          { value: 'exempt', label: 'Exempt' },
        ],
        hint: 'Purchase funding fee since April 7, 2023. Under 5% down is 2.15% the first time and 3.3% after that. At least 5% down is 1.5%, and at least 10% down is 1.25%. Exempt is $0, including VA disability compensation and an active-duty Purple Heart.',
      },
      {
        key: 'vaFeeMode',
        label: 'Pay funding fee',
        kind: 'segment',
        showIf: (values) => values.loanType === 'va' && values.vaUse !== 'exempt',
        options: [
          { value: 'rolled', label: 'Roll in' },
          { value: 'upfront', label: 'At closing' },
        ],
        hint: 'Roll in adds the fee to the loan. At closing pays it with the down payment. The percent applies to the loan before the fee is added.',
      },
      { key: 'price', label: 'Home price', kind: 'number', prefix: '$', min: 0, ...amountMax, required: true },
      {
        key: 'down',
        label: 'Down payment',
        kind: 'number',
        prefix: '$',
        min: 0,
        ...amountMax,
        hint: (values) => values.loanType === 'va'
          ? 'VA loans allow $0 down. 5% down lowers the funding fee to 1.5%, and 10% down lowers it to 1.25%.'
          : '',
      },
      { key: 'annualRate', label: 'Annual rate', kind: 'number', suffix: '%', min: 0, max: 100, hint: 'APR, compounded monthly.' },
      termField('term', 'Term', ['years', 'months', 'days']),
      { key: 'tax', label: 'Property tax / year', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'insurance', label: 'Home insurance / year', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'hoa', label: 'HOA / month', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'extra', label: 'Extra monthly payment', kind: 'number', prefix: '$', min: 0, ...amountMax },
    ],
    compute: computeMortgage,
  },
  {
    id: 'rent',
    name: 'Rent',
    group: 'Borrowing',
    icon: 'key',
    description: 'Monthly housing cost of a lease, including fees and a rent-free promotion.',
    defaults: {
      rent: '2200',
      years: '1',
      months: '0',
      days: '0',
      promo: 'none',
      freeYears: '0',
      freeMonths: '1',
      freeDays: '0',
      increase: '0',
      insurance: '180',
      utilities: '150',
      parking: '0',
      pet: '0',
      deposit: '2200',
    },
    examples: [
      {
        name: 'One-year apartment',
        values: {
          rent: '2200',
          years: '1',
          increase: '0',
          insurance: '180',
          utilities: '150',
          parking: '0',
          pet: '0',
          deposit: '2200',
        },
      },
      {
        name: 'Two-year house',
        values: {
          rent: '2800',
          years: '2',
          increase: '3',
          insurance: '240',
          utilities: '220',
          parking: '75',
          pet: '50',
          deposit: '2800',
        },
      },
      {
        name: 'One month free',
        values: {
          rent: '2200',
          years: '1',
          promo: 'free',
          freeMonths: '1',
          increase: '0',
          insurance: '180',
          utilities: '150',
          parking: '0',
          pet: '0',
          deposit: '2200',
        },
      },
    ],
    fields: [
      { key: 'rent', label: 'Monthly rent', kind: 'number', prefix: '$', min: 0, ...amountMax, required: true },
      termField('lease', 'Lease length', ['years', 'months', 'days']),
      {
        key: 'promo',
        label: 'Promotion',
        kind: 'segment',
        options: [
          { value: 'none', label: 'None' },
          { value: 'free', label: 'Months free' },
        ],
      },
      termField('freeTerm', 'Rent free', ['freeYears', 'freeMonths', 'freeDays'], {
        showIf: (values) => values.promo === 'free',
        hint: 'Waives base rent for this long at the start of the lease. Other fees are still due. 30 days count as one month.',
      }),
      { key: 'increase', label: 'Annual rent increase', kind: 'number', suffix: '%', min: 0, max: 100, hint: 'Applied to base rent at the start of each year.' },
      { key: 'insurance', label: 'Renter’s insurance / year', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'utilities', label: 'Utilities / month', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'parking', label: 'Parking / month', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'pet', label: 'Pet rent / month', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'deposit', label: 'Security deposit', kind: 'number', prefix: '$', min: 0, ...amountMax, hint: 'Collected up front. It is not part of the monthly payment.' },
    ],
    compute: computeRent,
  },
  {
    id: 'salestax',
    name: 'Sales tax',
    group: 'Spending',
    icon: 'receipt',
    description: 'Price after sales tax for one item or a list, with an optional comment on the receipt.',
    defaults: {
      entry: 'single',
      price: '49.99',
      quantity: '1',
      comment: '',
      items: JSON.stringify([defaultSaleItem]),
      state: 'CA',
      local: '0',
    },
    examples: [
      { name: 'California purchase', values: { price: '49.99', quantity: '1', state: 'CA', local: '0' } },
      { name: 'Texas with local tax', values: { price: '120', quantity: '2', state: 'TX', local: '2' } },
      {
        name: 'Grocery list',
        values: {
          entry: 'list',
          state: 'TX',
          local: '2',
          items: JSON.stringify([
            { comment: 'Milk', price: '4.29', quantity: '2' },
            { comment: 'Bread', price: '3.50', quantity: '1' },
          ]),
        },
      },
    ],
    fields: [
      {
        key: 'entry',
        label: 'Item price',
        kind: 'segment',
        options: [
          { value: 'single', label: 'One price' },
          { value: 'list', label: 'List' },
        ],
      },
      {
        key: 'price',
        label: 'Item price',
        kind: 'number',
        prefix: '$',
        min: 0,
        ...amountMax,
        hint: 'Price before tax.',
        required: true,
        showIf: (values) => values.entry !== 'list',
      },
      {
        key: 'quantity',
        label: 'Quantity',
        kind: 'number',
        min: 0,
        max: 1000000,
        required: true,
        showIf: (values) => values.entry !== 'list',
      },
      {
        key: 'comment',
        label: 'Comment',
        kind: 'text',
        hint: 'Optional. It shows on the receipt and does not change the tax.',
        showIf: (values) => values.entry !== 'list',
      },
      {
        key: 'items',
        label: 'Items',
        kind: 'items',
        hint: 'Each line has its own price. Leave the comment blank to keep the line unnamed.',
        showIf: (values) => values.entry === 'list',
      },
      {
        key: 'state',
        label: 'State',
        kind: 'select',
        options: stateOptions,
        hint: 'Statewide rate as of 2026. California, Utah, and Virginia include the local tax charged everywhere in the state.',
      },
      { key: 'local', label: 'Local tax', kind: 'number', suffix: '%', min: 0, max: 15, hint: 'City or county tax added on top of the state rate.' },
    ],
    compute: computeSalesTax,
  },
  {
    id: 'subscriptions',
    name: 'Subscriptions',
    group: 'Spending',
    icon: 'subs',
    description: 'Monthly total for streaming, music, memberships, and other small subscriptions.',
    defaults: {
      discount: 'full',
      billing: 'monthly',
      services: JSON.stringify([
        { service: 'youtube', name: '', price: '' },
        { service: 'spotify', name: '', price: '' },
      ]),
    },
    examples: [
      {
        name: 'YouTube and Spotify',
        values: {
          discount: 'full',
          billing: 'monthly',
          services: JSON.stringify([
            { service: 'youtube', name: '', price: '' },
            { service: 'spotify', name: '', price: '' },
          ]),
        },
      },
      {
        name: 'First responder',
        values: {
          discount: 'responder',
          billing: 'monthly',
          services: JSON.stringify([
            { service: 'peacock', name: '', price: '' },
            { service: 'youtubetv', name: '', price: '' },
            { service: 'peloton', name: '', price: '' },
          ]),
        },
      },
      {
        name: 'Student streaming',
        values: {
          discount: 'student',
          billing: 'monthly',
          services: JSON.stringify([
            { service: 'spotify', name: '', price: '' },
            { service: 'hulu', name: '', price: '' },
            { service: 'prime', name: '', price: '' },
          ]),
        },
      },
    ],
    fields: [
      {
        key: 'discount',
        label: 'Price',
        kind: 'segment',
        options: [
          { value: 'full', label: 'Full price' },
          { value: 'student', label: 'Student' },
          { value: 'military', label: 'Military' },
          { value: 'responder', label: 'First responder' },
        ],
        hint: 'Student, military, and first responder prices are used when that service publishes one. Otherwise the row stays at full price.',
      },
      {
        key: 'billing',
        label: 'Billing',
        kind: 'segment',
        options: [
          { value: 'monthly', label: 'Monthly' },
          { value: 'annual', label: 'Annual' },
        ],
        hint: 'Annual uses the yearly list price divided by 12 when that plan publishes one.',
      },
      {
        key: 'services',
        label: 'Subscriptions',
        kind: 'lines',
        max: 12,
        addLabel: 'Add subscription',
        itemNoun: 'subscription',
        blank: { service: 'custom', name: '', price: '', comment: '' },
        hint: 'The monthly amount starts at the list price. Type over it when the price changes, or clear it to use the list price again. A comment is your own description.',
        columns: [
          {
            key: 'service',
            label: 'Service',
            type: 'select',
            wide: true,
            options: [
              ...subscriptionCatalog.map((service) => ({ value: service.id, label: `${service.group} · ${service.name}` })),
              { value: 'custom', label: 'Custom' },
            ],
          },
          {
            key: 'comment',
            label: 'Comment',
            type: 'text',
            wide: true,
            placeholder: 'Description',
            spellcheck: true,
          },
          {
            key: 'name',
            label: 'Custom name',
            type: 'text',
            placeholder: 'Name',
            readOnly: (row) => row.service !== 'custom',
            value: (row) => (row.service === 'custom' ? row.name : ''),
          },
          {
            key: 'price',
            label: 'Monthly',
            type: 'number',
            prefix: '$',
            value: (row, rowValues) => {
              if (String(row.price || '').trim()) return row.price
              if (row.service === 'custom') return ''
              const service = subscriptionById(row.service)
              const quote = quoteSubscription(service, rowValues.discount, rowValues.billing)
              if (!quote) return ''
              const rounded = Math.round(quote.monthly * 100) / 100
              return String(rounded)
            },
          },
        ],
      },
    ],
    compute: computeSubscriptions,
  },
  {
    id: 'savings',
    name: 'Savings goal',
    group: 'Planning',
    icon: 'target',
    description: 'Monthly amount to reach a target, or how long a contribution will take.',
    defaults: {
      goal: '15000',
      current: '2500',
      annualRate: '4',
      mode: 'time',
      monthly: '400',
      years: '3',
      months: '0',
      days: '0',
    },
    examples: [
      {
        name: 'Emergency fund',
        values: { goal: '15000', current: '2500', annualRate: '4', mode: 'time', monthly: '400', years: '3' },
      },
      {
        name: 'House down payment',
        values: { goal: '80000', current: '12000', annualRate: '5', mode: 'payment', monthly: '500', years: '6' },
      },
    ],
    fields: [
      { key: 'goal', label: 'Goal', kind: 'number', prefix: '$', min: 0, ...amountMax, required: true },
      { key: 'current', label: 'Already saved', kind: 'number', prefix: '$', min: 0, ...amountMax },
      { key: 'annualRate', label: 'Annual return', kind: 'number', suffix: '%', min: 0, max: 100, hint: 'Compounded monthly.' },
      {
        key: 'mode',
        label: 'Solve for',
        kind: 'segment',
        options: [
          { value: 'time', label: 'Time to goal' },
          { value: 'payment', label: 'Monthly amount' },
        ],
      },
      {
        key: 'monthly',
        label: 'Monthly deposit',
        kind: 'number',
        prefix: '$',
        min: 0,
        ...amountMax,
        showIf: (values) => values.mode === 'time',
      },
      termField('goalTime', 'Time', ['years', 'months', 'days'], { showIf: (values) => values.mode !== 'time' }),
    ],
    compute: computeSavings,
  },
  {
    id: 'percent',
    name: 'Percentage',
    group: 'Planning',
    icon: 'slide',
    description: 'Yearly total for a percent of hourly, weekly, biweekly, monthly, or annual income.',
    defaults: {
      income: '80000',
      paid: 'annual',
      hours: '40',
      weeks: '52',
      percent: '20',
    },
    examples: [
      { name: 'Twenty percent', values: { income: '80000', paid: 'annual', percent: '20' } },
      { name: 'A third of monthly pay', values: { income: '6000', paid: 'monthly', percent: '30' } },
      { name: 'Ten percent of a weekly paycheck', values: { income: '1000', paid: 'weekly', percent: '10' } },
      { name: 'Twenty percent of an hourly wage', values: { income: '25', paid: 'hourly', hours: '40', weeks: '52', percent: '20' } },
    ],
    fields: [
      {
        key: 'income',
        label: 'Income',
        kind: 'number',
        prefix: '$',
        min: 0,
        ...amountMax,
        required: true,
        hint: (values) => (values.paid === 'hourly' ? 'Pay for one hour.' : ''),
      },
      {
        key: 'paid',
        label: 'Paid',
        kind: 'segment',
        options: [
          { value: 'hourly', label: 'Hourly' },
          { value: 'weekly', label: 'Weekly' },
          { value: 'biweekly', label: 'Biweekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'annual', label: 'Annual' },
        ],
        hint: 'How often this income is paid. Hourly is one hour of pay. Biweekly is 26 paychecks a year.',
      },
      {
        key: 'hours',
        label: 'Hours per week',
        kind: 'number',
        min: 0,
        max: 168,
        required: true,
        showIf: (values) => values.paid === 'hourly',
        hint: 'Paid hours in a normal week. 40 is full time.',
      },
      {
        key: 'weeks',
        label: 'Weeks per year',
        kind: 'number',
        min: 0,
        max: 52,
        required: true,
        showIf: (values) => values.paid === 'hourly',
        hint: '52 is a full year. Use fewer for unpaid time off.',
      },
      {
        key: 'percent',
        label: 'Percent of income',
        kind: 'slider',
        min: 0,
        max: 100,
        step: 1,
        suffix: '%',
        hint: 'Drag to choose the share of this income.',
      },
    ],
    compute: computePercent,
  },
  {
    id: 'diminish',
    name: 'Capital diminishing',
    group: 'Net worth',
    icon: 'diminish',
    description: 'Remaining capital after a declining-balance rate for the asset, or a rate you enter, is applied to the value left each year.',
    defaults: {
      asset: 'custom',
      cost: '30000',
      rate: '20',
      years: '5',
      months: '0',
      days: '0',
      salvage: '0',
    },
    examples: [
      { name: 'Computer', values: { asset: 'technology', cost: '2000', rate: '40', years: '5', salvage: '0' } },
      { name: 'Car', values: { asset: 'vehicles', cost: '30000', rate: '40', years: '5', salvage: '0' } },
      { name: 'Furniture with a salvage floor', values: { asset: 'furniture', cost: '8000', rate: '28.57', years: '7', salvage: '1000' } },
      { name: 'Custom rate', values: { asset: 'custom', cost: '30000', rate: '20', years: '5', salvage: '0' } },
    ],
    fields: [
      {
        key: 'asset',
        label: 'Asset',
        kind: 'select',
        options: DIMINISH_TYPES.map((item) => ({
          value: item.value,
          label: item.rate ? `${item.label} · ${item.rate}%` : item.label,
        })),
        hint: (values) => diminishType(values.asset).note,
      },
      { key: 'cost', label: 'Asset cost', kind: 'number', prefix: '$', min: 0, ...amountMax, required: true, hint: 'Capital at the start.' },
      {
        key: 'rate',
        label: 'Depreciation rate',
        kind: 'number',
        suffix: '%',
        min: 0,
        max: 100,
        required: true,
        readOnly: (values) => diminishType(values.asset).value !== 'custom',
        displayValue: (values) => {
          const type = diminishType(values.asset)
          return type.value === 'custom' ? null : type.rate
        },
        hint: (values) => diminishType(values.asset).value === 'custom'
          ? 'Fixed percent of the remaining capital, taken off once a year.'
          : 'Filled from the asset. Choose Custom to enter a different rate.',
      },
      termField('time', 'Time', ['years', 'months', 'days']),
      { key: 'salvage', label: 'Salvage value', kind: 'number', prefix: '$', min: 0, ...amountMax, hint: 'Depreciation stops at this amount. Leave it at 0 to let the capital fall toward nothing.' },
    ],
    compute: computeDiminish,
  },
  {
    id: 'networth',
    name: 'Net worth',
    group: 'Net worth',
    icon: 'scale',
    description: 'Assets minus debts, with monthly bills counted beside the balance.',
    defaults: {
      entries: JSON.stringify([{ ...worthBlank }]),
    },
    examples: [
      {
        name: 'Checking and a bill',
        values: {
          entries: JSON.stringify([
            { kind: 'asset', name: 'Checking', amount: '4200' },
            { kind: 'debt', name: 'Personal loan', amount: '1500' },
            { kind: 'bill', name: 'Electric', amount: '110' },
          ]),
        },
      },
    ],
    fields: [
      {
        key: 'entries',
        label: 'Other balances',
        kind: 'lines',
        max: 12,
        addLabel: 'Add item',
        itemNoun: 'item',
        blank: worthBlank,
        hint: 'Assets and debts are balances. A monthly bill is one month of cost. Savings, a home, cards, rent, and subscriptions are copied in after you change those calculators. A blank row is left out.',
        columns: [
          {
            key: 'kind',
            label: 'Kind',
            type: 'select',
            options: [
              { value: 'asset', label: 'Asset' },
              { value: 'debt', label: 'Debt' },
              { value: 'bill', label: 'Monthly bill' },
            ],
          },
          { key: 'name', label: 'Name', type: 'text', wide: true, placeholder: 'Optional', spellcheck: true, focus: true },
          { key: 'amount', label: 'Amount', type: 'number', prefix: '$' },
        ],
      },
    ],
    compute: computeNetWorth,
  },
  {
    id: 'exchange',
    name: 'Exchange',
    group: 'Currency',
    icon: 'globe',
    description: 'Convert an amount into another currency, and see it in every other currency.',
    defaults: {
      amount: '100',
      from: 'USD',
      to: 'EUR',
      query: '',
    },
    examples: [
      { name: 'US dollars to euros', values: { amount: '100', from: 'USD', to: 'EUR', query: '' } },
      { name: 'Euros to yen', values: { amount: '250', from: 'EUR', to: 'JPY', query: '' } },
    ],
    fields: [
      { key: 'amount', label: 'Amount', kind: 'number', min: 0, ...amountMax, required: true },
      {
        key: 'from',
        label: 'From',
        kind: 'combo',
        hint: 'Open the list and search by name or code.',
        get options() { return exchangeOptions() },
      },
      {
        key: 'to',
        label: 'To',
        kind: 'combo',
        hint: 'Open the list and search by name or code.',
        get options() { return exchangeOptions() },
      },
      {
        key: 'query',
        label: 'Find currency',
        kind: 'text',
        placeholder: 'Name or code',
        spellcheck: false,
        hint: 'Filters the list below. Leave it blank to see every other currency.',
      },
    ],
    compute: computeExchange,
  },
  {
    id: 'calc',
    name: 'Calculator',
    group: 'Tools',
    icon: 'calc',
    description: 'Add, subtract, multiply, and divide.',
    defaults: {
      expression: '40*25+5*37.5',
    },
    examples: [
      { name: 'Weekly pay sketch', values: { expression: '40*25+5*37.5' } },
      { name: 'Split a bill', values: { expression: '(86.40+12)/3' } },
    ],
    fields: [
      { key: 'expression', label: 'Expression', kind: 'keypad' },
    ],
    compute: computeCalc,
  },
  {
    id: 'scientific',
    name: 'Scientific',
    group: 'Scientific',
    icon: 'sci',
    description: 'Sine, roots, powers, and the rest of a scientific keypad.',
    defaults: {
      angle: 'deg',
      expression: 'sin(30)+sqrt(9)',
    },
    examples: [
      { name: 'Sine of 30 degrees', values: { angle: 'deg', expression: 'sin(30)' } },
      { name: 'Quarter turn in radians', values: { angle: 'rad', expression: 'sin(pi/2)' } },
      { name: 'Powers and a factorial', values: { angle: 'deg', expression: '2^10+5!' } },
    ],
    fields: [
      {
        key: 'angle',
        label: 'Angle',
        kind: 'segment',
        options: [
          { value: 'deg', label: 'Degrees' },
          { value: 'rad', label: 'Radians' },
        ],
        hint: 'Sine, cosine, tangent, and their inverses use this.',
      },
      {
        key: 'expression',
        label: 'Expression',
        kind: 'keypad',
        letters: true,
        padClass: 'scientific',
        keys: [
          ['c', 'C', 'op'], ['back', '⌫', 'op'], ['(', '(', 'op'], [')', ')', 'op'], ['/', '÷', 'op'],
          ['sin(', 'sin', 'op'], ['cos(', 'cos', 'op'], ['tan(', 'tan', 'op'], ['log(', 'log', 'op'], ['*', '×', 'op'],
          ['asin(', 'asin', 'op'], ['acos(', 'acos', 'op'], ['atan(', 'atan', 'op'], ['ln(', 'ln', 'op'], ['-', '−', 'op'],
          ['sqrt(', '√', 'op'], ['^2', 'x²', 'op'], ['^', 'xʸ', 'op'], ['!', 'n!', 'op'], ['+', '+', 'op'],
          ['7', '7', ''], ['8', '8', ''], ['9', '9', ''], ['pi', 'π', 'op'], ['%', '%', 'op'],
          ['4', '4', ''], ['5', '5', ''], ['6', '6', ''], ['e', 'e', 'op'], ['^-1', '1/x', 'op'],
          ['1', '1', ''], ['2', '2', ''], ['3', '3', ''], ['0', '0', ''], ['.', '.', ''],
          ['=', '=', 'equals wide'],
        ],
      },
    ],
    compute: computeScientific,
  },
]

const byId = Object.fromEntries(calculators.map((calc) => [calc.id, calc]))

export function isCalcId(value) {
  return Object.prototype.hasOwnProperty.call(byId, value)
}

export function getCalculator(id) {
  const found = byId[id]
  if (!found) throw new Error(`Unknown calculator: ${id}`)
  return found
}

export function visibleFields(calc, values) {
  return calc.fields.filter((field) => !field.showIf || field.showIf(values))
}

function sameStoredValue(left, right) {
  return String(left ?? '') === String(right ?? '')
}

export function fieldsForReport(calc, values, enteredOnly = false) {
  const fields = visibleFields(calc, values)
  if (!enteredOnly) return fields
  return fields.filter((field) => {
    if (field.kind === 'span') {
      return field.parts.some((part) => !sameStoredValue(values[part.key], calc.defaults[part.key]))
    }
    return !sameStoredValue(values[field.key], calc.defaults[field.key])
  })
}

export function defaultInputs() {
  const inputs = {}
  for (const calc of calculators) inputs[calc.id] = { ...calc.defaults }
  return inputs
}

function blankFieldValue(field) {
  if (field.kind === 'number' || field.kind === 'slider' || field.kind === 'text' || field.kind === 'keypad') return ''
  if (field.kind === 'items') return JSON.stringify([{ comment: '', price: '', quantity: '' }])
  if (field.kind === 'lines') {
    const blank = { ...(field.blank || { amount: '' }) }
    for (const key of Object.keys(blank)) {
      if (key === 'kind' || key === 'service') continue
      blank[key] = ''
    }
    return JSON.stringify([blank])
  }
  return null
}

export function blankInputs() {
  const inputs = {}
  for (const calc of calculators) {
    const next = { ...calc.defaults }
    for (const field of calc.fields) {
      if (field.kind === 'span') {
        for (const part of field.parts) next[part.key] = ''
        continue
      }
      const cleared = blankFieldValue(field)
      if (cleared !== null) next[field.key] = cleared
    }
    inputs[calc.id] = next
  }
  return inputs
}

function readNumeric(raw, required) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return required ? { error: 'Enter a number' } : { value: 0 }
  }
  const n = parseLooseNumber(raw)
  if (n === null) return { error: 'Enter a number' }
  return { value: n }
}

function readFields(calc, values) {
  const fieldErrors = {}
  const numbers = {}
  for (const field of visibleFields(calc, values)) {
    if (field.kind === 'span') {
      for (const part of field.parts) {
        const parsed = readNumeric(values[part.key], false)
        if (parsed.error) fieldErrors[part.key] = parsed.error
        else if (parsed.value < 0) fieldErrors[part.key] = 'Must be at least 0'
        else if (part.max !== undefined && parsed.value > part.max) fieldErrors[part.key] = `Must be at most ${part.max}`
        else numbers[part.key] = parsed.value
      }
      continue
    }
    if (field.kind !== 'number' && field.kind !== 'slider') continue
    const parsed = readNumeric(values[field.key], field.required)
    if (parsed.error) fieldErrors[field.key] = parsed.error
    else if (field.min !== undefined && parsed.value < field.min) fieldErrors[field.key] = `Must be at least ${field.min}`
    else if (field.max !== undefined && parsed.value > field.max) fieldErrors[field.key] = field.maxMessage || `Must be at most ${field.max}`
    else numbers[field.key] = parsed.value
  }
  return { fieldErrors, numbers }
}

function fail(fieldErrors, formError) {
  return { ok: false, fieldErrors, formError }
}

function requirePositive(fieldErrors, numbers, key, message) {
  if (!fieldErrors[key] && numbers[key] !== undefined && numbers[key] <= 0) fieldErrors[key] = message
}

function termMonths(fieldErrors, numbers, yearsKey, monthsKey, daysKey, errorKey) {
  if ([yearsKey, monthsKey, daysKey].some((key) => fieldErrors[key] || numbers[key] === undefined)) return null
  let total = numbers[yearsKey] * 12 + numbers[monthsKey] + numbers[daysKey] / 30
  const nearest = Math.round(total)
  if (Math.abs(total - nearest) < 1e-8) total = nearest
  if (!(total > 0)) {
    fieldErrors[errorKey] = 'Enter at least 1 day'
    return null
  }
  if (total > 1200 + 1e-8) {
    fieldErrors[errorKey] = 'Keep the term to 100 years or less'
    return null
  }
  return total
}

function payoffDetail(termMonths, payoffMonths) {
  const date = formatMonthYear(addMonths(new Date(), payoffMonths))
  const early = termMonths - payoffMonths
  if (early > 0) return `Payoff ${date} · ${formatDuration(early)} early`
  return `Payoff ${date}`
}

function loanFormula(principal, annualRate, months, scheduled) {
  if (annualRate === 0) {
    return [
      'Rate is 0, so the payment is the amount divided by the number of months.',
      '',
      `M = P / n`,
      `P = ${money(principal)}`,
      `n = ${months} months`,
      `M = ${money(scheduled)}`,
    ]
  }
  const r = annualRate / 100 / 12
  return [
    'M = P · r(1+r)^n / ((1+r)^n − 1)',
    '',
    `P = ${money(principal)}`,
    `annual rate = ${percentNumber(annualRate)}`,
    `r = ${sig(annualRate / 100)} / 12 = ${sig(r)}`,
    `n = ${months} months`,
    `M = ${money(scheduled)}`,
    '',
    'APR is converted to a monthly rate by dividing by 12.',
  ]
}

function scheduleFromRows(columns, rows) {
  return { columns, rows }
}

function compoundSchedule(rows) {
  return scheduleFromRows(
    [
      { key: 'year', label: 'Year', align: 'left' },
      { key: 'deposit', label: 'Deposits', align: 'right' },
      { key: 'interest', label: 'Interest', align: 'right' },
      { key: 'balance', label: 'Balance', align: 'right' },
    ],
    rows.map((row) => ({
      year: String(row.year),
      deposit: money(row.deposit),
      interest: money(row.interest),
      balance: money(row.balance),
    })),
  )
}

function balanceChart(name, balances, xLabels, guides, label) {
  return {
    label,
    series: [{ name, values: balances }],
    guides,
    xLabels,
  }
}

function computeCompound(values) {
  const calc = getCalculator('compound')
  const { fieldErrors, numbers } = readFields(calc, values)
  const months = termMonths(fieldErrors, numbers, 'years', 'months', 'days', 'time')
  if (Object.keys(fieldErrors).length || months === null) return fail(fieldErrors)
  const years = months / 12

  const frequency = ['monthly', 'yearly', 'none'].includes(values.contributionFrequency)
    ? values.contributionFrequency
    : 'monthly'
  const compounds = Number(values.compounds)
  const n = [1, 2, 4, 12, 365].includes(compounds) ? compounds : 12
  const contribution = frequency === 'none' ? 0 : numbers.contribution

  const projected = projectCompound({
    principal: numbers.principal,
    annualRatePercent: numbers.annualRate,
    years,
    compoundsPerYear: n,
    contribution,
    contributionFrequency: frequency,
  })
  if (!projected.ok) return fail({}, projected.error)

  const value = projected.value
  const labels = { 1: 'annually', 2: 'semiannually', 4: 'quarterly', 12: 'monthly', 365: 'daily' }
  const series = [{ name: 'Balance', values: value.balances }]
  if (contribution > 0) series.push({ name: 'Contributed', values: value.contributedSeries })

  const rate = numbers.annualRate / 100
  const formula = rate === 0
    ? [
        'Rate is 0, so future value is the starting amount plus deposits.',
        '',
        `Starting amount = ${money(numbers.principal)}`,
        `Deposits = ${money(value.totalContributed - numbers.principal)}`,
        `FV = ${money(value.futureValue)}`,
      ]
    : [
        'FV = P(1 + r/n)^(nt) + deposits at the end of each period',
        '',
        `P = ${money(numbers.principal)}`,
        `deposit = ${money(contribution)} ${frequency === 'none' ? '' : frequency}`.trim(),
        `annual rate = ${percentNumber(numbers.annualRate)}`,
        `n = ${n} (${labels[n]})`,
        `t = ${formatDuration(months)}`,
        `FV = ${money(value.futureValue)}`,
        '',
        'Deposits are added at the end of each period.',
      ]

  return {
    ok: true,
    result: {
      headline: {
        label: 'Future value',
        value: money(value.futureValue),
        detail: `${money(value.interestEarned)} earned on ${money(value.totalContributed)} put in`,
      },
      stats: [
        { label: 'Interest earned', value: money(value.interestEarned), tone: value.interestEarned > 0 ? 'positive' : undefined },
        { label: 'Amount put in', value: money(value.totalContributed) },
        { label: 'Deposits', value: money(value.totalContributed - numbers.principal) },
        { label: 'Compounding', value: labels[n][0].toUpperCase() + labels[n].slice(1) },
      ],
      chart: {
        label: `Balance over ${formatDuration(months)}`,
        series,
        xLabels: ['Now', formatDuration(months)],
      },
      schedule: compoundSchedule(value.rows),
      formula,
      summary: `Future value ${money(value.futureValue)}`,
      raw: {
        futureValue: value.futureValue,
        interestEarned: value.interestEarned,
        totalContributed: value.totalContributed,
      },
    },
  }
}

function computeReturn(values) {
  const calc = getCalculator('return')
  const { fieldErrors, numbers } = readFields(calc, values)
  requirePositive(fieldErrors, numbers, 'initial', 'Enter a starting value greater than zero')
  const months = termMonths(fieldErrors, numbers, 'years', 'months', 'days', 'time')
  if (Object.keys(fieldErrors).length || months === null) return fail(fieldErrors)

  const { initial, final } = numbers
  const years = months / 12
  const gain = final - initial
  const simple = gain / initial
  const cagr = (final / initial) ** (1 / years) - 1
  if (!Number.isFinite(cagr)) return fail({}, 'Could not calculate a return for these inputs.')

  const steps = Math.max(1, Math.ceil(years))
  const series = []
  const rows = []
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(years, i)
    const value = i === steps ? final : initial * (1 + cagr) ** t
    series.push(value)
    if (i === 0) continue
    rows.push({
      year: Number.isInteger(t) ? String(t) : plain(t, 1),
      value: money(value),
      gain: money(value - initial),
    })
  }

  const tone = cagr >= 0 ? 'positive' : 'negative'
  return {
    ok: true,
    result: {
      headline: {
        label: 'Annualized return',
        value: percentNumber(cagr * 100),
        detail: `${gain >= 0 ? 'Gain' : 'Loss'} of ${money(Math.abs(gain))} over ${formatDuration(months)}`,
        tone,
      },
      stats: [
        { label: 'Simple return', value: percentNumber(simple * 100), tone },
        { label: 'Gain', value: money(gain), tone },
        { label: 'Starting value', value: money(initial) },
        { label: 'Ending value', value: money(final) },
      ],
      chart: {
        label: `Value over ${formatDuration(months)} at a constant annualized return`,
        series: [{ name: 'Value', values: series }],
        xLabels: ['Start', formatDuration(months)],
      },
      schedule: scheduleFromRows(
        [
          { key: 'year', label: 'Year', align: 'left' },
          { key: 'value', label: 'Value', align: 'right' },
          { key: 'gain', label: 'Gain', align: 'right' },
        ],
        rows,
      ),
      formula: [
        'CAGR = (ending / starting)^(1 / years) − 1',
        '',
        `starting = ${money(initial)}`,
        `ending = ${money(final)}`,
        `time = ${formatDuration(months)}`,
        `simple return = ${percentNumber(simple * 100)}`,
        `CAGR = ${percentNumber(cagr * 100)}`,
      ],
      summary: `Annualized return ${percentNumber(cagr * 100)}`,
      raw: { simpleReturn: simple, cagr, gain },
    },
  }
}

function scheduledPayment(principal, annualRatePercent, months) {
  if (!(principal > 0) || !(months > 0)) return null
  const paid = amortize(principal, annualRatePercent, months, 0)
  return paid.ok ? paid.value.scheduled : null
}

function vaFundingRate(down, price, use) {
  if (use === 'exempt' || !(price > 0)) return 0
  const downCents = Math.round(down * 100)
  const priceCents = Math.round(price * 100)
  if (downCents * 10 >= priceCents) return 0.0125
  if (downCents * 20 >= priceCents) return 0.015
  return use === 'subsequent' ? 0.033 : 0.0215
}

function vaFundingReason(down, price, use) {
  if (use === 'exempt') return 'The funding fee is $0 because this borrower is exempt.'
  const downCents = Math.round(down * 100)
  const priceCents = Math.round(price * 100)
  const band = downCents * 10 >= priceCents
    ? 'with 10% or more down'
    : downCents * 20 >= priceCents
      ? 'with 5% or more down'
      : 'with less than 5% down'
  const which = use === 'subsequent' ? 'A later use of a VA loan' : 'The first use of a VA loan'
  return `${which} ${band} uses the VA purchase funding fee in effect since April 7, 2023.`
}

function mortgageSuggestion(numbers, months, escrow, options = {}) {
  const va = options.va === true
  const principal = options.principal
  const twentyDown = numbers.down + 0.005 >= numbers.price * 0.2
  const withinFifteen = months <= 180 + 1e-6
  if ((va || twentyDown) && withinFifteen) {
    const base = scheduledPayment(va ? principal : numbers.price - numbers.down, numbers.annualRate, months)
    if (base == null) return null
    return {
      payment: base * 13 / 12 + escrow,
      note: va
        ? 'Suggested payment adds one extra principal payment a year. A VA loan has no monthly mortgage insurance, so this keeps the down payment you entered.'
        : 'Suggested payment adds one extra principal payment a year. That is a common way to shorten a mortgage that already has 20% down and a term of 15 years or less.',
    }
  }
  if (va) {
    const payment = scheduledPayment(principal, numbers.annualRate, 180)
    if (payment == null) return null
    return {
      payment: payment + escrow,
      note: 'Suggested payment is a 15-year schedule on this VA loan. VA loans do not charge monthly mortgage insurance, so the down payment stays the one you entered.',
    }
  }
  const down = Math.max(numbers.down, numbers.price * 0.2)
  const term = months > 180 ? 180 : months
  const payment = scheduledPayment(numbers.price - down, numbers.annualRate, term)
  if (payment == null) return null
  return {
    payment: payment + escrow,
    note: months > 180
      ? 'Suggested payment is a 15-year schedule with at least 20% down. Twenty percent down is the usual line before mortgage insurance, and 15 years is the common faster fixed term.'
      : 'Suggested payment uses at least 20% down on this term. Lenders generally require mortgage insurance when the loan is more than 80% of the price.',
  }
}

function loanResult(principal, annualRate, termMonths, extra, headlineLabel) {
  const amortized = amortize(principal, annualRate, termMonths, extra)
  if (!amortized.ok) return fail({}, amortized.error)
  const value = amortized.value
  const monthly = value.scheduled + extra
  const stats = []
  if (extra > 0) {
    stats.push({ label: 'Scheduled payment', value: money(value.scheduled) })
    stats.push({ label: 'Extra payment', value: money(extra) })
  }
  stats.push(
    { label: 'Total interest', value: money(value.totalInterest), tone: 'negative' },
    { label: 'Total paid', value: money(value.totalPaid) },
    { label: 'Payoff', value: formatDuration(value.payoffMonths) },
  )

  return {
    ok: true,
    value,
    monthly,
    result: {
      headline: {
        label: headlineLabel,
        value: money(monthly),
        detail: payoffDetail(termMonths, value.payoffMonths),
      },
      stats,
      chart: balanceChart(
        'Balance',
        value.balances,
        ['Now', formatDuration(value.payoffMonths)],
        undefined,
        'Remaining balance',
      ),
      schedule: scheduleFromRows(
        [
          { key: 'year', label: 'Year', align: 'left' },
          { key: 'payment', label: 'Payment', align: 'right' },
          { key: 'principal', label: 'Principal', align: 'right' },
          { key: 'interest', label: 'Interest', align: 'right' },
          { key: 'balance', label: 'Balance', align: 'right' },
        ],
        value.yearly.map((row) => ({
          year: String(row.year),
          payment: money(row.payment),
          principal: money(row.principal),
          interest: money(row.interest),
          balance: money(row.balance),
        })),
      ),
      formula: loanFormula(principal, annualRate, termMonths, value.scheduled),
      summary: `${headlineLabel} ${money(monthly)}`,
      raw: {
        scheduledPayment: value.scheduled,
        monthlyPayment: monthly,
        totalInterest: value.totalInterest,
        totalPaid: value.totalPaid,
        payoffMonths: value.payoffMonths,
      },
    },
  }
}

function computeMortgage(values) {
  const calc = getCalculator('mortgage')
  const { fieldErrors, numbers } = readFields(calc, values)
  requirePositive(fieldErrors, numbers, 'price', 'Enter a home price greater than zero')
  if (!fieldErrors.down && !fieldErrors.price && numbers.down >= numbers.price) {
    fieldErrors.down = numbers.down > numbers.price
      ? 'Down payment is larger than the home price'
      : 'Down payment covers the full price'
  }
  const months = termMonths(fieldErrors, numbers, 'years', 'months', 'days', 'term')
  if (Object.keys(fieldErrors).length || months === null) return fail(fieldErrors)
  const va = values.loanType === 'va'
  const baseLoan = numbers.price - numbers.down
  const fundingFeeRate = va ? vaFundingRate(numbers.down, numbers.price, values.vaUse) : 0
  const fundingFee = Math.round(baseLoan * fundingFeeRate * 100) / 100
  const rollFee = va && fundingFee > 0 && values.vaFeeMode !== 'upfront'
  const loanAmount = baseLoan + (rollFee ? fundingFee : 0)
  const dueAtClosing = numbers.down + (rollFee ? 0 : fundingFee)

  const built = loanResult(loanAmount, numbers.annualRate, months, numbers.extra, 'Principal and interest')
  if (!built.ok) return built

  const taxMonth = numbers.tax / 12
  const insuranceMonth = numbers.insurance / 12
  const housing = built.monthly + taxMonth + insuranceMonth + numbers.hoa
  const downPercent = numbers.down / numbers.price
  const stats = [
    { label: 'Principal and interest', value: money(built.monthly) },
    { label: 'Property tax', value: money(taxMonth) },
    { label: 'Insurance', value: money(insuranceMonth) },
  ]
  if (numbers.hoa > 0) stats.push({ label: 'HOA', value: money(numbers.hoa) })
  stats.push(
    { label: 'Loan amount', value: money(loanAmount) },
    { label: 'Down payment', value: `${money(numbers.down)} · ${percentNumber(downPercent * 100)}` },
  )
  if (va) {
    stats.push({
      label: 'VA funding fee',
      value: `${money(fundingFee)} · ${percentNumber(fundingFeeRate * 100)}`,
    })
    if (!rollFee && fundingFee > 0) stats.push({ label: 'Due at closing', value: money(dueAtClosing) })
  }
  stats.push(
    { label: 'Total interest', value: money(built.value.totalInterest), tone: 'negative' },
    { label: 'Payoff', value: formatDuration(built.value.payoffMonths) },
  )
  const escrow = taxMonth + insuranceMonth + numbers.hoa
  const suggestion = mortgageSuggestion(numbers, months, escrow, { va, principal: loanAmount })
  if (suggestion) stats.push({ label: 'Suggested payment', value: money(suggestion.payment) })

  const formula = [
    ...built.result.formula,
    '',
    `Home price = ${money(numbers.price)}`,
    `Down payment = ${money(numbers.down)} (${percentNumber(downPercent * 100)})`,
    ...(va
      ? [
          `Loan before funding fee = ${money(baseLoan)}`,
          `VA funding fee = ${money(baseLoan)} × ${percentNumber(fundingFeeRate * 100)} = ${money(fundingFee)}`,
          rollFee
            ? `Loan amount = ${money(baseLoan)} + ${money(fundingFee)} = ${money(loanAmount)}`
            : `Loan amount = ${money(loanAmount)}`,
          vaFundingReason(numbers.down, numbers.price, values.vaUse),
          rollFee
            ? 'The funding fee is financed, so principal and interest include it. VA loans have no monthly mortgage insurance.'
            : fundingFee > 0
              ? 'The funding fee is paid at closing and is not part of the loan. VA loans have no monthly mortgage insurance.'
              : 'No funding fee is added. VA loans have no monthly mortgage insurance.',
        ]
      : [`Loan amount = ${money(loanAmount)}`]),
    `Taxes = ${money(taxMonth)} / month`,
    `Insurance = ${money(insuranceMonth)} / month`,
    `HOA = ${money(numbers.hoa)} / month`,
    `Monthly housing = ${money(housing)}`,
    ...(suggestion ? ['', suggestion.note] : []),
  ]

  return {
    ok: true,
    result: {
      ...built.result,
      headline: {
        label: 'Monthly housing',
        value: money(housing),
        detail: built.result.headline.detail,
      },
      stats,
      formula,
      summary: `Monthly housing ${money(housing)}`,
      raw: {
        ...built.result.raw,
        monthlyHousing: housing,
        loanAmount,
        baseLoan,
        fundingFee,
        fundingFeeRate,
        dueAtClosing,
        suggestedPayment: suggestion ? suggestion.payment : null,
      },
      schedule: {
        ...built.result.schedule,
        columns: built.result.schedule.columns.map((column) =>
          column.key === 'payment' ? { ...column, label: 'P&I' } : column,
        ),
      },
    },
  }
}

function savingsResult({ goal, current, annualRate, months, payment, mode }) {
  if (current >= goal) {
    const headline = mode === 'time'
      ? {
          label: 'Time to goal',
          value: 'Already saved',
          detail: `${money(current)} already covers ${money(goal)}.`,
        }
      : {
          label: 'Monthly deposit',
          value: money(0),
          detail: `${money(current)} already covers ${money(goal)}.`,
        }
    return {
      ok: true,
      result: {
        headline,
        stats: [
          { label: 'Already saved', value: money(current) },
          { label: 'Goal', value: money(goal) },
        ],
        chart: balanceChart('Balance', [current], ['Now', 'Now'], [{ value: goal, label: 'Goal' }], 'Savings'),
        schedule: compoundSchedule([]),
        formula: ['The amount already saved is at least the goal.', '', `Saved = ${money(current)}`, `Goal = ${money(goal)}`],
        summary: headline.value === 'Already saved' ? 'Goal already saved' : 'Monthly deposit $0.00',
        raw: { monthlyPayment: 0, months: 0, futureValue: current },
      },
    }
  }

  const monthlyRate = annualRate / 100 / 12
  const projected = projectMonthly(current, monthlyRate, payment, months)
  if (!projected.ok) return fail({}, projected.error)

  const date = formatMonthYear(addMonths(new Date(), months))
  const deposited = payment * months
  const interest = projected.value.futureValue - current - deposited
  const headline = mode === 'time'
    ? {
        label: 'Time to goal',
        value: formatDuration(months),
        detail: `Reaches ${money(goal)} in ${date}.`,
      }
    : {
        label: 'Monthly deposit',
        value: money(payment),
        detail: payment === 0
          ? `Growth alone reaches the goal within ${formatDuration(months)}.`
          : `Reaches ${money(goal)} in ${formatDuration(months)}.`,
      }

  const formula = annualRate === 0
    ? [
        'Rate is 0, so progress is the current savings plus deposits.',
        '',
        `Goal = ${money(goal)}`,
        `Already saved = ${money(current)}`,
        `Monthly deposit = ${money(payment)}`,
        `Months = ${months}`,
      ]
    : [
        'FV = PV(1 + r)^n + PMT · ((1 + r)^n − 1) / r',
        '',
        `Goal = ${money(goal)}`,
        `PV = ${money(current)}`,
        `r = ${sig(monthlyRate)} per month`,
        `n = ${months} months`,
        `PMT = ${money(payment)}`,
        '',
        'Deposits are added at the end of each month.',
        ...subscriptionFormula(),
      ]

  return {
    ok: true,
    result: {
      headline,
      stats: [
        { label: 'Projected balance', value: money(projected.value.futureValue) },
        { label: 'Deposits', value: money(deposited) },
        { label: 'Interest earned', value: money(interest), tone: interest > 0 ? 'positive' : undefined },
        { label: 'Annual return', value: percentNumber(annualRate) },
        ...subscriptionStat(),
      ],
      chart: {
        label: `Balance toward ${money(goal)}`,
        series: [{ name: 'Balance', values: projected.value.balances }],
        guides: [{ value: goal, label: 'Goal' }],
        xLabels: ['Now', formatDuration(months)],
      },
      schedule: compoundSchedule(projected.value.rows),
      formula,
      summary: mode === 'time' ? `Time to goal ${formatDuration(months)}` : `Monthly deposit ${money(payment)}`,
      raw: { monthlyPayment: payment, months, futureValue: projected.value.futureValue },
    },
  }
}

function computeSavings(values) {
  const calc = getCalculator('savings')
  const { fieldErrors, numbers } = readFields(calc, values)
  requirePositive(fieldErrors, numbers, 'goal', 'Enter a goal greater than zero')
  const mode = values.mode === 'payment' ? 'payment' : 'time'
  if (Object.keys(fieldErrors).length) return fail(fieldErrors)

  const monthlyRate = numbers.annualRate / 100 / 12
  if (mode === 'time') {
    const months = monthsToGoal(numbers.current, numbers.goal, monthlyRate, numbers.monthly, 1200)
    if (months === null) {
      return fail({}, 'This goal is not reached within 100 years. Increase the deposit or the return.')
    }
    return savingsResult({
      goal: numbers.goal,
      current: numbers.current,
      annualRate: numbers.annualRate,
      months,
      payment: numbers.monthly,
      mode,
    })
  }

  const months = termMonths(fieldErrors, numbers, 'years', 'months', 'days', 'goalTime')
  if (Object.keys(fieldErrors).length || months === null) return fail(fieldErrors)
  const payment = paymentForTarget(numbers.current, numbers.goal, monthlyRate, months)
  if (payment === null || !Number.isFinite(payment)) {
    return fail({}, 'Could not solve for a monthly deposit with these inputs.')
  }
  return savingsResult({
    goal: numbers.goal,
    current: numbers.current,
    annualRate: numbers.annualRate,
    months,
    payment,
    mode,
  })
}

function openedCalculator(id) {
  if (!inputsDiffer(id)) return null
  const saved = programInputs?.[id]
  if (!saved) return null
  const outcome = getCalculator(id).compute(saved)
  if (!outcome.ok) return null
  return { saved, outcome }
}

function positiveAmount(saved, key) {
  const n = parseLooseNumber(saved?.[key])
  return n !== null && n > 0 ? n : 0
}

function linkedWorthItems() {
  const items = []
  const savings = openedCalculator('savings')
  const savedBalance = savings ? positiveAmount(savings.saved, 'current') : 0
  if (savedBalance > 0) items.push({ name: 'Savings', kind: 'asset', amount: savedBalance, note: 'Already saved' })

  const mortgage = openedCalculator('mortgage')
  if (mortgage) {
    const price = positiveAmount(mortgage.saved, 'price')
    const loan = mortgage.outcome.result.raw.loanAmount
    if (price > 0) items.push({ name: 'Home', kind: 'asset', amount: price, note: 'Home price' })
    if (loan > 0) items.push({ name: 'Mortgage', kind: 'debt', amount: loan, note: 'Loan balance' })
  }

  const cards = openedCalculator('creditcard')
  if (cards) {
    parseLines(cards.saved.cards, cardBlank).forEach((row, index) => {
      const balance = parseLooseNumber(row.balance)
      if (balance === null || balance <= 0) return
      items.push({
        name: row.name.trim() || `Card ${index + 1}`,
        kind: 'debt',
        amount: balance,
        note: 'Card balance',
      })
    })
  }

  const rent = openedCalculator('rent')
  if (rent) {
    const deposit = positiveAmount(rent.saved, 'deposit')
    const monthly = rent.outcome.result.raw.monthlyHousing
    if (deposit > 0) items.push({ name: 'Security deposit', kind: 'asset', amount: deposit, note: 'Held on the lease' })
    if (monthly > 0) items.push({ name: 'Rent', kind: 'bill', amount: monthly, note: 'Monthly housing' })
  }

  const subscriptions = subscriptionLink()
  if (subscriptions && subscriptions.monthly > 0) {
    items.push({ name: 'Subscriptions', kind: 'bill', amount: subscriptions.monthly, note: 'Monthly total' })
  }

  const dti = openedCalculator('dti')
  if (dti) {
    parseLines(dti.saved.others, otherBlank).forEach((row) => {
      const amount = parseLooseNumber(row.amount)
      if (amount === null || amount <= 0) return
      items.push({
        name: row.comment.trim() || 'Other debt',
        kind: 'bill',
        amount,
        note: 'Other debts from Debt to income',
      })
    })
  }

  return items
}

function readWorthEntries(values, fieldErrors) {
  const rows = parseLines(values.entries, worthBlank)
  const items = []
  rows.forEach((row, index) => {
    const name = row.name.trim()
    const raw = String(row.amount ?? '').trim()
    if (!name && !raw) return
    const parsed = readNumeric(row.amount, false)
    const amount = parsed.value
    const key = `entries-${index}-amount`
    if (parsed.error) {
      fieldErrors[key] = parsed.error
      return
    }
    if (amount < 0) {
      fieldErrors[key] = 'Must be at least 0'
      return
    }
    if (amount === 0) return
    const kind = row.kind === 'debt' || row.kind === 'bill' ? row.kind : 'asset'
    items.push({
      name: name || (kind === 'asset' ? 'Asset' : kind === 'debt' ? 'Debt' : 'Bill'),
      kind,
      amount,
      note: 'Added here',
    })
  })
  return items
}

function computeDiminish(values) {
  const calc = getCalculator('diminish')
  const type = diminishType(values.asset)
  const rated = type.value === 'custom' ? values : { ...values, rate: type.rate }
  const { fieldErrors, numbers } = readFields(calc, rated)
  requirePositive(fieldErrors, numbers, 'cost', 'Enter a cost greater than zero')
  const months = termMonths(fieldErrors, numbers, 'years', 'months', 'days', 'time')
  if (!fieldErrors.salvage && numbers.salvage !== undefined && numbers.cost !== undefined && numbers.salvage > numbers.cost) {
    fieldErrors.salvage = 'Salvage value cannot be more than the cost'
  }
  if (Object.keys(fieldErrors).length || months === null) return fail(fieldErrors)

  const rate = numbers.rate / 100
  const years = months / 12
  const salvage = numbers.salvage
  const whole = Math.floor(years + 1e-9)
  const fraction = years - whole
  const slices = []
  for (let year = 1; year <= whole; year += 1) slices.push({ label: String(year), length: 1 })
  if (fraction > 1e-8) slices.push({ label: formatDuration(fraction * 12), length: fraction })

  let book = numbers.cost
  const rows = []
  for (const slice of slices) {
    const next = Math.max(salvage, book * (1 - rate) ** slice.length)
    rows.push({
      period: slice.label,
      opening: book,
      depreciation: book - next,
      closing: next,
    })
    book = next
  }
  const remaining = book
  const lost = numbers.cost - remaining
  const balances = [numbers.cost, ...rows.map((row) => row.closing)]
  const reachedSalvage = salvage > 0 && remaining <= salvage + 0.005 && lost + 0.005 < numbers.cost * (1 - (1 - rate) ** years)

  return {
    ok: true,
    result: {
      headline: {
        label: 'Remaining capital',
        value: money(remaining),
        detail: `${money(lost)} depreciated from ${money(numbers.cost)}`,
      },
      stats: [
        { label: 'Depreciation', value: money(lost), tone: lost > 0 ? 'negative' : undefined },
        { label: 'Rate', value: percentNumber(numbers.rate) },
        { label: 'Time', value: formatDuration(months) },
        { label: 'Salvage value', value: money(salvage) },
      ],
      chart: balanceChart(
        'Capital',
        balances,
        ['Start', formatDuration(months)],
        salvage > 0 ? [{ value: salvage, label: 'Salvage' }] : [],
        `Capital over ${formatDuration(months)}`,
      ),
      schedule: scheduleFromRows(
        [
          { key: 'period', label: 'Year', align: 'left' },
          { key: 'opening', label: 'Opening', align: 'right' },
          { key: 'depreciation', label: 'Depreciation', align: 'right' },
          { key: 'closing', label: 'Closing', align: 'right' },
        ],
        rows.map((row) => ({
          period: row.period,
          opening: money(row.opening),
          depreciation: money(row.depreciation),
          closing: money(row.closing),
        })),
      ),
      formula: [
        'Remaining capital = cost × (1 − rate)^years',
        'Depreciation for a full year = capital at the start of that year × rate',
        'A partial year uses the same rate for that fraction of a year.',
        'Remaining capital does not fall below the salvage value.',
        '',
        `Cost = ${money(numbers.cost)}`,
        `Rate = ${percentNumber(numbers.rate)}`,
        `Years = ${plain(years, Number.isInteger(years) ? 0 : 2)}`,
        `Salvage value = ${money(salvage)}`,
        `Remaining capital = ${money(remaining)}`,
        `Depreciation = ${money(lost)}`,
        '',
        'The usual declining-balance rate is 200% divided by the recovery period. 15-year property uses 150% instead.',
        type.value === 'custom' ? 'Custom uses the rate you entered.' : type.note,
        'This applies that rate to the capital left each year. A tax form also uses a half-year convention and can switch to straight line, so this is not a tax schedule.',
        ...(reachedSalvage ? ['The salvage value stopped depreciation before the rate alone would have.'] : []),
      ],
      summary: `Remaining capital ${money(remaining)}`,
      raw: { remaining, depreciation: lost, years, rate: numbers.rate },
    },
  }
}

function computeNetWorth(values) {
  const fieldErrors = {}
  const custom = readWorthEntries(values, fieldErrors)
  if (Object.keys(fieldErrors).length) return fail(fieldErrors)

  const items = [...linkedWorthItems(), ...custom]
  const assets = items.filter((item) => item.kind === 'asset').reduce((sum, item) => sum + item.amount, 0)
  const debts = items.filter((item) => item.kind === 'debt').reduce((sum, item) => sum + item.amount, 0)
  const monthly = items.filter((item) => item.kind === 'bill').reduce((sum, item) => sum + item.amount, 0)
  const net = assets - debts
  const afterYear = net - monthly * 12
  const kindLabel = { asset: 'Asset', debt: 'Debt', bill: 'Monthly bill' }
  const ordered = ['asset', 'debt', 'bill'].flatMap((kind) => items.filter((item) => item.kind === kind))
  const rows = ordered.length
    ? ordered.map((item) => ({
        item: item.name,
        kind: kindLabel[item.kind],
        amount: item.kind === 'bill' ? `${money(item.amount)} / month` : money(item.amount),
        note: item.note,
      }))
    : [{ item: 'Nothing counted yet', kind: '—', amount: '—', note: 'Change another calculator, or add a balance here.' }]

  const stats = [
    { label: 'Assets', value: money(assets), tone: assets > 0 ? 'positive' : undefined },
    { label: 'Debts', value: money(debts), tone: debts > 0 ? 'negative' : undefined },
    { label: 'Monthly bills', value: money(monthly), tone: monthly > 0 ? 'negative' : undefined },
  ]
  if (monthly > 0) {
    stats.push({
      label: 'After a year of bills',
      value: money(afterYear),
      tone: afterYear > 0.005 ? 'positive' : afterYear < -0.005 ? 'negative' : undefined,
    })
  }

  const formula = [
    'Net worth = assets − debts',
    'Monthly bills stay beside the balance. One year of those bills is shown on its own.',
    'A home counts as its price, and the mortgage counts as a debt, so the difference is the equity.',
    '',
    ...ordered.map((item) => `${item.name} = ${item.kind === 'bill' ? `${money(item.amount)} / month` : money(item.amount)} (${item.note})`),
    '',
    `Assets = ${money(assets)}`,
    `Debts = ${money(debts)}`,
    `Net worth = ${money(net)}`,
    `Monthly bills = ${money(monthly)}`,
    `After a year of bills = ${money(afterYear)}`,
    '',
    'Balances are copied from calculators you have changed. The same dollars entered in two calculators are counted in both.',
  ]

  return {
    ok: true,
    result: {
      headline: {
        label: 'Net worth',
        value: money(net),
        tone: net > 0.005 ? 'positive' : net < -0.005 ? 'negative' : undefined,
        detail: ordered.length
          ? `${money(assets)} in assets · ${money(debts)} owed · ${money(monthly)} a month in bills`
          : 'Change Savings, Mortgage, or another calculator and the balance shows up here.',
      },
      stats,
      chart: ordered.length
        ? {
            label: 'Assets down to net worth',
            series: [{ name: 'Balance', values: [assets, net] }],
            xLabels: ['Assets', 'Net worth'],
          }
        : null,
      schedule: scheduleFromRows(
        [
          { key: 'item', label: 'Item', align: 'left' },
          { key: 'kind', label: 'Kind', align: 'left' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'note', label: 'Note', align: 'left' },
        ],
        rows,
      ),
      formula,
      summary: `Net worth ${money(net)}`,
      raw: { assets, debts, net, monthly, afterYear },
    },
  }
}

function formatFreeMonths(months) {
  const rounded = Math.round(months * 100) / 100
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded)
  return rounded === 1 ? '1 month' : `${text} months`
}

function projectLease(rent, months, growth, extras, freeMonths = 0) {
  const rows = []
  const costs = []
  let totalRent = 0
  let totalHousing = 0
  let rentWaived = 0
  let covered = 0
  let freeLeft = freeMonths
  let year = 1
  while (covered < months) {
    const inYear = Math.min(12, months - covered)
    const yearRent = rent * (1 + growth) ** (year - 1)
    const monthly = yearRent + extras
    if (!Number.isFinite(monthly) || monthly > 1e15) return null
    const freeInYear = Math.min(freeLeft, inYear)
    const waived = yearRent * freeInYear
    const rentPaid = yearRent * (inYear - freeInYear)
    const housingPaid = rentPaid + extras * inYear
    totalRent += rentPaid
    totalHousing += housingPaid
    rentWaived += waived
    if (!Number.isFinite(totalHousing) || totalHousing > 1e15) return null
    rows.push({
      year,
      months: inYear,
      freeMonths: freeInYear,
      rent: yearRent,
      monthly,
      paid: housingPaid,
      cumulative: totalHousing,
    })
    costs.push(housingPaid / inYear)
    freeLeft -= freeInYear
    covered += inYear
    year += 1
  }
  return { rows, costs, totalRent, totalHousing, rentWaived }
}

function computeRent(values) {
  const calc = getCalculator('rent')
  const { fieldErrors, numbers } = readFields(calc, values)
  requirePositive(fieldErrors, numbers, 'rent', 'Enter a rent greater than zero')
  const months = termMonths(fieldErrors, numbers, 'years', 'months', 'days', 'lease')
  let freeMonths = 0
  if (values.promo === 'free') {
    const free = termMonths(fieldErrors, numbers, 'freeYears', 'freeMonths', 'freeDays', 'freeTerm')
    if (free !== null && months !== null && free > months) fieldErrors.freeTerm = 'Free time can’t be longer than the lease'
    else if (free !== null && !fieldErrors.freeTerm) freeMonths = free
  }
  if (Object.keys(fieldErrors).length || months === null) return fail(fieldErrors)

  const extras = numbers.insurance / 12 + numbers.utilities + numbers.parking + numbers.pet
  const projected = projectLease(numbers.rent, months, numbers.increase / 100, extras, freeMonths)
  if (!projected) return fail({}, 'This grows too large to calculate. Try a lower increase or a shorter lease.')

  const monthly = numbers.rent + extras
  const firstMonthRent = numbers.rent * Math.max(0, 1 - freeMonths)
  const moveIn = firstMonthRent + extras + numbers.deposit
  const effective = projected.totalHousing / months
  const finalMonthly = projected.rows[projected.rows.length - 1].monthly
  const end = formatMonthYear(addMonths(new Date(), months))
  const stats = [
    { label: 'Base rent', value: money(numbers.rent) },
    { label: 'Insurance', value: money(numbers.insurance / 12) },
    { label: 'Utilities', value: money(numbers.utilities) },
  ]
  if (numbers.parking > 0) stats.push({ label: 'Parking', value: money(numbers.parking) })
  if (numbers.pet > 0) stats.push({ label: 'Pet rent', value: money(numbers.pet) })
  if (freeMonths > 0) {
    stats.push(
      { label: 'Months rent free', value: formatFreeMonths(freeMonths) },
      { label: 'Rent waived', value: money(projected.rentWaived), tone: 'positive' },
    )
  }
  if (numbers.increase > 0) stats.push({ label: 'Monthly in the final year', value: money(finalMonthly) })
  stats.push(
    { label: 'Security deposit', value: money(numbers.deposit) },
    { label: 'Due at move-in', value: money(moveIn) },
    { label: 'Total over the lease', value: money(projected.totalHousing), tone: 'negative' },
    { label: 'Average monthly', value: money(effective) },
  )

  const scheduleColumns = [
    { key: 'year', label: 'Year', align: 'left' },
    { key: 'rent', label: 'Rent', align: 'right' },
    { key: 'monthly', label: 'Monthly', align: 'right' },
  ]
  if (freeMonths > 0) scheduleColumns.push({ key: 'free', label: 'Free', align: 'right' })
  scheduleColumns.push(
    { key: 'paid', label: 'Paid', align: 'right' },
    { key: 'cumulative', label: 'Cumulative', align: 'right' },
  )

  const formula = [
    'Monthly housing = rent + insurance / 12 + utilities + parking + pet rent',
    'Rent in year k = starting rent × (1 + annual increase)^(k − 1)',
    '',
    `Starting rent = ${money(numbers.rent)} / month`,
    `Insurance = ${money(numbers.insurance / 12)} / month`,
    `Utilities = ${money(numbers.utilities)} / month`,
    `Parking = ${money(numbers.parking)} / month`,
    `Pet rent = ${money(numbers.pet)} / month`,
    `Annual increase = ${formatRate(numbers.increase)}`,
    `Lease = ${formatDuration(months)}`,
    `Monthly housing = ${money(monthly)}`,
    `Due at move-in = ${money(moveIn)}`,
    `Total over the lease = ${money(projected.totalHousing)}`,
  ]
  if (freeMonths > 0) {
    formula.push(
      `Months rent free = ${formatFreeMonths(freeMonths)}`,
      `Rent waived = ${money(projected.rentWaived)}`,
      `Effective monthly = ${money(effective)}`,
      '',
      'Free months waive base rent at the start of the lease. Insurance, utilities, parking, and pet rent are still due.',
    )
  }
  formula.push('', 'The security deposit is due up front and is not included in the monthly housing cost.')

  return {
    ok: true,
    result: {
      headline: freeMonths > 0
        ? {
            label: 'Effective monthly',
            value: money(effective),
            detail: `Due at move-in ${money(moveIn)} · ${formatFreeMonths(freeMonths)} rent free · through ${end}`,
          }
        : {
            label: 'Monthly housing',
            value: money(monthly),
            detail: `Due at move-in ${money(moveIn)} · through ${end}`,
          },
      stats,
      chart: {
        label: 'Monthly housing over the lease',
        series: [{ name: 'Monthly cost', values: projected.costs }],
        xLabels: ['Year 1', projected.rows.length === 1 ? 'Year 1' : `Year ${projected.rows.length}`],
      },
      schedule: scheduleFromRows(
        scheduleColumns,
        projected.rows.map((row) => ({
          year: String(row.year),
          rent: money(row.rent),
          monthly: money(row.monthly),
          free: row.freeMonths > 0 ? formatFreeMonths(row.freeMonths) : '—',
          paid: money(row.paid),
          cumulative: money(row.cumulative),
        })),
      ),
      formula,
      summary: freeMonths > 0 ? `Effective monthly ${money(effective)}` : `Monthly housing ${money(monthly)}`,
      raw: {
        monthlyHousing: monthly,
        totalHousing: projected.totalHousing,
        totalRent: projected.totalRent,
        rentWaived: projected.rentWaived,
        effective,
        moveIn,
        months,
        freeMonths,
      },
    },
  }
}

function readSaleComment(fieldErrors, key, raw) {
  const comment = String(raw || '').trim()
  if (comment.length > 80) fieldErrors[key] = 'Keep the comment under 80 characters'
  return comment
}

function readSaleLine(item, index, fieldErrors) {
  const prefix = `item-${index}`
  const commentText = String(item.comment || '').trim()
  const priceText = String(item.price || '').trim()
  const quantityText = String(item.quantity || '').trim()
  if (!commentText && !priceText && !quantityText) return null
  const comment = readSaleComment(fieldErrors, `${prefix}-comment`, item.comment)
  const price = parseLooseNumber(item.price)
  if (price === null) fieldErrors[`${prefix}-price`] = 'Enter a number'
  else if (price <= 0) fieldErrors[`${prefix}-price`] = 'Enter a price greater than zero'
  else if (price > 1e12) fieldErrors[`${prefix}-price`] = 'Enter a smaller amount'
  const quantity = parseLooseNumber(item.quantity)
  if (quantity === null) fieldErrors[`${prefix}-quantity`] = 'Enter a number'
  else if (quantity <= 0) fieldErrors[`${prefix}-quantity`] = 'Enter a quantity greater than zero'
  else if (quantity > 1000000) fieldErrors[`${prefix}-quantity`] = 'Must be at most 1000000'
  if (fieldErrors[`${prefix}-comment`] || fieldErrors[`${prefix}-price`] || fieldErrors[`${prefix}-quantity`]) return null
  return { comment, price, quantity, amount: price * quantity }
}

function saleLineLabel(line, index, count) {
  const name = line.comment || (count === 1 ? 'Item price' : `Item ${index + 1}`)
  if (line.quantity === 1) return name
  const qty = plain(line.quantity, Number.isInteger(line.quantity) ? 0 : 2)
  return `${name} × ${qty}`
}

function computeSalesTax(values) {
  const calc = getCalculator('salestax')
  const entry = values.entry === 'list' ? 'list' : 'single'
  const { fieldErrors, numbers } = readFields(calc, values)
  let lines = []
  if (entry === 'single') {
    requirePositive(fieldErrors, numbers, 'price', 'Enter a price greater than zero')
    requirePositive(fieldErrors, numbers, 'quantity', 'Enter a quantity greater than zero')
    const comment = readSaleComment(fieldErrors, 'comment', values.comment)
    if (!fieldErrors.price && !fieldErrors.quantity && !fieldErrors.comment && numbers.price !== undefined && numbers.quantity !== undefined) {
      lines = [{ comment, price: numbers.price, quantity: numbers.quantity, amount: numbers.price * numbers.quantity }]
    }
  } else {
    parseSaleItems(values.items).forEach((item, index) => {
      const line = readSaleLine(item, index, fieldErrors)
      if (line) lines.push(line)
    })
  }
  const state = stateSalesTax.find((item) => item.code === values.state)
  if (!state) fieldErrors.state = 'Choose a state'
  if (Object.keys(fieldErrors).length) return fail(fieldErrors)

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0)
  const quantityTotal = lines.reduce((sum, line) => sum + line.quantity, 0)
  if (!Number.isFinite(subtotal) || subtotal > 1e15) return fail({}, 'This is too large to calculate. Try smaller prices.')
  const stateRate = state.rate / 100
  const localRate = numbers.local / 100
  const stateTax = subtotal * stateRate
  const localTax = subtotal * localRate
  const tax = stateTax + localTax
  const total = subtotal + tax
  const combined = state.rate + numbers.local
  const stats = [
    { label: 'Subtotal', value: money(subtotal) },
    { label: `${state.name} tax`, value: `${money(stateTax)} · ${formatRate(state.rate)}` },
  ]
  if (numbers.local > 0) stats.push({ label: 'Local tax', value: `${money(localTax)} · ${formatRate(numbers.local)}` })
  stats.push(
    { label: 'Sales tax', value: money(tax), tone: tax > 0 ? 'negative' : undefined },
    { label: 'Combined rate', value: formatRate(combined) },
  )

  const quantityLabel = quantityTotal === 1 ? '1 item' : `${plain(quantityTotal, Number.isInteger(quantityTotal) ? 0 : 2)} items`
  const note = lines.length === 1 ? lines[0].comment : ''
  const receipt = [
    ...(entry === 'list'
      ? lines.map((line, index) => ({ line: saleLineLabel(line, index, lines.length), amount: money(line.amount) }))
      : [
          { line: lines[0].comment || 'Item price', amount: money(lines[0].price) },
          { line: 'Quantity', amount: plain(lines[0].quantity, Number.isInteger(lines[0].quantity) ? 0 : 2) },
        ]),
    { line: 'Subtotal', amount: money(subtotal) },
    { line: `${state.name} tax`, amount: money(stateTax) },
    ...(numbers.local > 0 ? [{ line: 'Local tax', amount: money(localTax) }] : []),
    { line: 'Total', amount: money(total) },
  ]
  const formula = [
    entry === 'list' ? 'Subtotal = sum of each price × quantity' : 'Subtotal = price × quantity',
    'Tax = subtotal × (state rate + local rate)',
    'Total = subtotal + tax',
    '',
  ]
  if (entry === 'list') {
    lines.forEach((line, index) => {
      formula.push(`${saleLineLabel(line, index, lines.length)} = ${money(line.amount)}`)
    })
  } else {
    formula.push(`Price = ${money(lines[0].price)}`)
    formula.push(`Quantity = ${plain(lines[0].quantity, Number.isInteger(lines[0].quantity) ? 0 : 2)}`)
    if (lines[0].comment) formula.push(`Comment = ${lines[0].comment}`)
  }
  formula.push(
    `Subtotal = ${money(subtotal)}`,
    `${state.name} rate = ${formatRate(state.rate)}`,
    `Local rate = ${formatRate(numbers.local)}`,
    `Sales tax = ${money(tax)}`,
    `Total = ${money(total)}`,
    '',
    'Rates are statewide figures as of January 2026. City and county taxes are extra except where the state rate already includes a local tax charged everywhere.',
    'A comment is a note on the receipt. It is not taxed.',
  )

  return {
    ok: true,
    result: {
      headline: {
        label: 'Total price',
        value: money(total),
        detail: note
          ? `${note} · ${money(tax)} tax on ${quantityLabel} in ${state.name}`
          : `${money(tax)} tax on ${quantityLabel} in ${state.name}`,
      },
      stats,
      schedule: scheduleFromRows(
        [
          { key: 'line', label: 'Line', align: 'left' },
          { key: 'amount', label: 'Amount', align: 'right' },
        ],
        receipt,
      ),
      all: salesTaxAll(subtotal, numbers.local, state.code),
      formula,
      summary: `Total ${money(total)} in ${state.name}`,
      raw: {
        subtotal,
        stateTax,
        localTax,
        tax,
        total,
        rate: combined / 100,
        quantity: quantityTotal,
        lines: lines.length,
      },
    },
  }
}

function salesTaxAll(subtotal, localPercent, selectedCode) {
  const rows = stateSalesTax.map((item) => {
    const rate = item.rate + localPercent
    const tax = subtotal * rate / 100
    return {
      code: item.code,
      state: item.name,
      rate: formatRate(rate),
      tax: money(tax),
      total: money(subtotal + tax),
    }
  })
  const ordered = [...rows.filter((row) => row.code === selectedCode), ...rows.filter((row) => row.code !== selectedCode)]
  return scheduleFromRows(
    [
      { key: 'state', label: 'State', align: 'left' },
      { key: 'rate', label: 'Rate', align: 'right' },
      { key: 'tax', label: 'Tax', align: 'right' },
      { key: 'total', label: 'Total', align: 'right' },
    ],
    ordered.map(({ state, rate, tax, total }) => ({ state, rate, tax, total })),
  )
}

function readCards(values, view = 'cards') {
  const cards = []
  const blocking = {}
  const warnings = {}
  let anyRow = false
  const checkPay = view !== 'utilization'
  const checkLimit = view !== 'methods'
  parseLines(values.cards, cardBlank).forEach((row, index) => {
    const name = String(row.name || '').trim()
    const balanceText = String(row.balance || '').trim()
    const limitText = String(row.limit || '').trim()
    const aprText = String(row.apr || '').trim()
    const minimumText = String(row.minimum || '').trim()
    if (!name && !balanceText && !limitText && !aprText && !minimumText) return
    anyRow = true
    if (name.length > 40) blocking[`cards-${index}-name`] = 'Keep the name under 40 characters'
    const balanceParsed = readNumeric(row.balance, true)
    const aprParsed = readNumeric(row.apr, false)
    const minimumParsed = readNumeric(row.minimum, false)
    const limitParsed = readNumeric(row.limit, false)
    if (balanceParsed.error) blocking[`cards-${index}-balance`] = balanceParsed.error
    else if (balanceParsed.value <= 0) blocking[`cards-${index}-balance`] = 'Enter a balance greater than zero'
    else if (balanceParsed.value > 1e12) blocking[`cards-${index}-balance`] = 'Enter a smaller amount'
    if (checkPay) {
      if (aprParsed.error) blocking[`cards-${index}-apr`] = aprParsed.error
      else if (aprParsed.value < 0) blocking[`cards-${index}-apr`] = 'Must be at least 0'
      else if (aprParsed.value > 100) blocking[`cards-${index}-apr`] = 'Must be at most 100'
      if (minimumParsed.error) blocking[`cards-${index}-minimum`] = minimumParsed.error
      else if (minimumParsed.value < 0) blocking[`cards-${index}-minimum`] = 'Must be at least 0'
      else if (minimumParsed.value > 1e12) blocking[`cards-${index}-minimum`] = 'Enter a smaller amount'
    }
    let limit = null
    if (limitText && checkLimit) {
      if (limitParsed.error) blocking[`cards-${index}-limit`] = limitParsed.error
      else if (limitParsed.value <= 0) blocking[`cards-${index}-limit`] = 'Enter a limit greater than zero'
      else if (limitParsed.value > 1e12) blocking[`cards-${index}-limit`] = 'Enter a smaller amount'
      else limit = limitParsed.value
    } else if (limitText && !limitParsed.error && limitParsed.value > 0 && limitParsed.value <= 1e12) {
      limit = limitParsed.value
    }
    const balance = balanceParsed.value
    const apr = aprParsed.error ? 0 : aprParsed.value
    const minimum = minimumParsed.error ? 0 : minimumParsed.value
    if (blocking[`cards-${index}-name`] || blocking[`cards-${index}-balance`] || blocking[`cards-${index}-limit`] || blocking[`cards-${index}-apr`] || blocking[`cards-${index}-minimum`]) return
    const monthInterest = balance * apr / 100 / 12
    if (checkPay && (minimum <= 0 || (monthInterest > 0.004 && minimum <= monthInterest + 0.004))) {
      warnings[`cards-${index}-minimum`] = 'Minimum payment needs to be higher'
    }
    if (checkLimit && limit != null && balance > limit + 0.004) {
      warnings[`cards-${index}-limit`] = 'Balance is over the credit limit'
    }
    cards.push({
      name: name || `Card ${index + 1}`,
      balance,
      limit,
      apr,
      minimum,
    })
  })
  return { cards, blocking, warnings, anyRow }
}

function creditUse(cards) {
  const measured = cards.filter((card) => card.limit > 0)
  if (!measured.length) return null
  const balance = measured.reduce((sum, card) => sum + card.balance, 0)
  const limit = measured.reduce((sum, card) => sum + card.limit, 0)
  return {
    balance,
    limit,
    ratio: balance / limit,
    skipped: cards.length - measured.length,
  }
}

function takeCardLimit(pool, shown) {
  const index = pool.findIndex((card) => (
    card.name === shown.name
    && Math.abs(card.balance - shown.startingBalance) < 0.02
    && Math.abs(card.apr - shown.apr) < 1e-9
  ))
  if (index < 0) return null
  return pool.splice(index, 1)[0].limit
}

function paymentClearsWithin(cards, budget, method, months) {
  const paid = payOffCards(cards, budget, method, months)
  return paid.ok && paid.value.paidOff && paid.value.payoffMonths <= months
}

function suggestCardPayment(cards, method) {
  const minimums = cards.reduce((sum, card) => sum + card.minimum, 0)
  const payoffNow = cards.reduce((sum, card) => sum + card.balance * (1 + card.apr / 100 / 12), 0)
  let low = Math.ceil(minimums * 100) / 100
  let high = Math.max(low, Math.ceil(payoffNow * 100) / 100)
  if (!paymentClearsWithin(cards, high, method, 36)) return null
  if (paymentClearsWithin(cards, low, method, 36)) return low
  for (let step = 0; step < 40; step++) {
    const mid = Math.round(((low + high) / 2) * 100) / 100
    if (paymentClearsWithin(cards, mid, method, 36)) high = mid
    else low = mid
  }
  return high
}

function creditListResult(cards, warnings) {
  const balance = cards.reduce((sum, card) => sum + card.balance, 0)
  const limits = cards.reduce((sum, card) => sum + (card.limit || 0), 0)
  const minimums = cards.reduce((sum, card) => sum + card.minimum, 0)
  const use = creditUse(cards)
  return {
    ok: true,
    fieldErrors: warnings,
    result: {
      headline: { label: 'Total balance', value: money(balance) },
      stats: [
        { label: 'Cards', value: String(cards.length) },
        { label: 'Combined minimums', value: money(minimums) },
        ...(limits > 0 ? [{ label: 'Credit limits', value: money(limits) }] : []),
      ],
      schedule: scheduleFromRows(
        [
          { key: 'card', label: 'Card', align: 'left' },
          { key: 'balance', label: 'Balance', align: 'right' },
          { key: 'limit', label: 'Limit', align: 'right' },
          { key: 'apr', label: 'APR', align: 'right' },
          { key: 'minimum', label: 'Minimum', align: 'right' },
        ],
        cards.map((card) => ({
          card: card.name,
          balance: money(card.balance),
          limit: card.limit > 0 ? money(card.limit) : '—',
          apr: percentNumber(card.apr),
          minimum: money(card.minimum),
        })),
      ),
      formula: [
        'Credit cards, Methods, and Utilization use this same list.',
        'A balance, APR, or minimum changed here is the one used by the payoff.',
        'A credit limit changed here is the one used for utilization.',
        '',
        ...cards.map((card) => `${card.name}: ${money(card.balance)}${card.limit > 0 ? ' of ' + money(card.limit) : ''}, ${percentNumber(card.apr)}, minimum ${money(card.minimum)}`),
        `Total balance = ${money(balance)}`,
      ],
      summary: `${cards.length} ${cards.length === 1 ? 'card' : 'cards'}, ${money(balance)}`,
      raw: {
        balance,
        count: cards.length,
        utilization: use ? use.ratio : null,
        utilizationBalance: use ? use.balance : 0,
        utilizationLimit: use ? use.limit : 0,
      },
    },
  }
}

function creditUtilizationResult(cards, warnings) {
  const use = creditUse(cards)
  const rows = cards.map((card) => {
    const ratio = card.limit > 0 ? card.balance / card.limit : null
    return {
      card: card.name,
      balance: money(card.balance),
      limit: card.limit > 0 ? money(card.limit) : '—',
      utilization: ratio == null ? '—' : percentNumber(ratio * 100),
    }
  })
  return {
    ok: true,
    fieldErrors: warnings,
    result: {
      headline: use
        ? {
            label: 'Credit utilization',
            value: percentNumber(use.ratio * 100),
            tone: use.ratio > 0.3 + 1e-9 ? 'negative' : undefined,
            detail: `${money(use.balance)} of ${money(use.limit)}${use.skipped ? ` · ${use.skipped} ${use.skipped === 1 ? 'card' : 'cards'} left out` : ''}`,
          }
        : {
            label: 'Credit utilization',
            value: 'Add a limit',
            detail: 'Enter a credit limit on a card. Utilization is the balance divided by that limit.',
          },
      stats: use
        ? [
            { label: 'Balances counted', value: money(use.balance) },
            { label: 'Limits counted', value: money(use.limit) },
          ]
        : [{ label: 'Total balance', value: money(cards.reduce((sum, card) => sum + card.balance, 0)) }],
      schedule: scheduleFromRows(
        [
          { key: 'card', label: 'Card', align: 'left' },
          { key: 'balance', label: 'Balance', align: 'right' },
          { key: 'limit', label: 'Limit', align: 'right' },
          { key: 'utilization', label: 'Utilization', align: 'right' },
        ],
        rows,
      ),
      formula: [
        'Credit utilization = balances ÷ credit limits. A blank limit is left out. Under 30% is the usual target.',
        'The balances and limits are the same cards as Credit cards and Methods.',
        '',
        ...cards.filter((card) => card.limit > 0).map((card) => `${card.name} = ${money(card.balance)} ÷ ${money(card.limit)} = ${percentNumber(card.balance / card.limit * 100)}`),
        ...(use
          ? [`Credit utilization = ${money(use.balance)} ÷ ${money(use.limit)} = ${percentNumber(use.ratio * 100)}${use.skipped ? `. ${use.skipped} ${use.skipped === 1 ? 'card is' : 'cards are'} left out` : ''}`]
          : ['No credit limit was entered, so utilization is not measured.']),
      ],
      summary: use ? `Credit utilization ${percentNumber(use.ratio * 100)}` : 'Add a credit limit',
      raw: {
        utilization: use ? use.ratio : null,
        utilizationBalance: use ? use.balance : 0,
        utilizationLimit: use ? use.limit : 0,
      },
    },
  }
}

function computeCreditCard(values) {
  const calc = getCalculator('creditcard')
  const view = values.view === 'methods' || values.view === 'utilization' ? values.view : 'cards'
  const { fieldErrors, numbers } = readFields(calc, values)
  const method = values.method === 'snowball' || values.method === 'minimums' ? values.method : 'avalanche'
  const { cards, blocking, warnings, anyRow } = readCards(values, view)
  if (view === 'methods' && method !== 'minimums') requirePositive(fieldErrors, numbers, 'payment', 'Enter a payment greater than zero')
  if (!cards.length) {
    return fail({
      ...fieldErrors,
      ...blocking,
      ...(anyRow ? {} : { 'cards-0-balance': 'Enter a number' }),
    })
  }
  if (Object.keys(blocking).length) return fail({ ...fieldErrors, ...blocking, ...warnings })
  if (view === 'cards') return creditListResult(cards, warnings)
  if (view === 'utilization') return creditUtilizationResult(cards, warnings)
  if (Object.keys(fieldErrors).length) return fail({ ...fieldErrors, ...blocking, ...warnings })

  const minimums = cards.reduce((sum, card) => sum + card.minimum, 0)
  const paymentWarning = {}
  if (method !== 'minimums' && numbers.payment + 0.009 < minimums) {
    paymentWarning.payment = `Minimum payment needs to be higher. At least ${money(minimums)} covers every minimum.`
  }
  const budget = method === 'minimums' ? minimums : numbers.payment
  const paid = payOffCards(cards, budget, method)
  if (!paid.ok) return fail({ ...blocking, ...warnings, ...paymentWarning }, paid.error)
  if (!paid.value.paidOff && method !== 'minimums' && !paymentWarning.payment) {
    paymentWarning.payment = 'Minimum payment needs to be higher'
  }
  const planMethod = method === 'minimums' ? 'avalanche' : method
  const suggested = suggestCardPayment(cards, planMethod)
  const income = suggested == null ? null : suggested / 0.36
  const value = paid.value
  const end = value.paidOff ? formatMonthYear(addMonths(new Date(), value.payoffMonths)) : ''
  const methodName = method === 'snowball' ? 'Snowball' : method === 'minimums' ? 'Minimums' : 'Avalanche'
  const otherMethod = method === 'snowball' ? 'avalanche' : 'snowball'
  const other = method === 'minimums' ? null : payOffCards(cards, budget, otherMethod)
  const warning = paymentWarning.payment || (Object.keys(warnings).length ? 'Minimum payment needs to be higher' : '')
  const use = creditUse(cards)
  const stats = [
    { label: 'Total balance', value: money(cards.reduce((sum, card) => sum + card.balance, 0)) },
    { label: 'Combined minimums', value: money(minimums) },
    { label: 'Monthly payment', value: money(budget) },
    { label: 'Total interest', value: money(value.totalInterest), tone: 'negative' },
  ]
  if (suggested != null) {
    stats.push(
      { label: 'Suggested payment', value: money(suggested) },
      { label: 'Income to handle it', value: money(income) },
    )
  }
  if (other?.ok && other.value.paidOff) {
    stats.push({
      label: otherMethod === 'avalanche' ? 'Avalanche interest' : 'Snowball interest',
      value: money(other.value.totalInterest),
    })
  }

  const shownErrors = { ...blocking, ...warnings, ...paymentWarning }
  return {
    ok: true,
    fieldErrors: shownErrors,
    result: {
      headline: {
        label: `${methodName} payoff`,
        value: value.paidOff ? formatDuration(value.payoffMonths) : 'Balance grows',
        tone: value.paidOff ? undefined : 'negative',
        detail: value.paidOff
          ? `Interest ${money(value.totalInterest)} · through ${end}`
          : `Still ${money(value.remaining)} after 50 years · interest ${money(value.totalInterest)}`,
        warning,
      },
      stats,
      chart: balanceChart(
        'Balance',
        value.balances,
        ['Now', value.paidOff ? formatDuration(value.payoffMonths) : '50 years'],
        undefined,
        'Remaining balance',
      ),
      schedule: scheduleFromRows(
        [
          { key: 'card', label: 'Card', align: 'left' },
          { key: 'balance', label: 'Balance', align: 'right' },
          { key: 'limit', label: 'Limit', align: 'right' },
          { key: 'utilization', label: 'Utilization', align: 'right' },
          { key: 'apr', label: 'APR', align: 'right' },
          { key: 'payoff', label: 'Payoff', align: 'right' },
          { key: 'interest', label: 'Interest', align: 'right' },
        ],
        (() => {
          const pool = cards.map((card) => ({ ...card }))
          return value.cards.map((card) => {
            const limit = takeCardLimit(pool, card)
            const ratio = limit > 0 ? card.startingBalance / limit : null
            return {
              card: card.name,
              balance: money(card.startingBalance),
              limit: limit > 0 ? money(limit) : '—',
              utilization: ratio == null ? '—' : percentNumber(ratio * 100),
              apr: percentNumber(card.apr),
              payoff: card.payoffMonths ? formatDuration(card.payoffMonths) : 'Not paid off',
              interest: money(card.interest),
            }
          })
        })(),
      ),
      formula: [
        method === 'avalanche'
          ? 'Avalanche pays every minimum, then sends the rest to the highest APR.'
          : method === 'snowball'
            ? 'Snowball pays every minimum, then sends the rest to the smallest balance.'
            : 'Minimums pay each card’s minimum. A finished card’s payment is not rolled forward.',
        'When a card is paid off, avalanche and snowball roll its minimum into the next card.',
        'A blank card is skipped. A payment below the combined minimums is still projected.',
        'Monthly rate = APR / 12',
        'Credit utilization = balances ÷ credit limits. A blank limit is left out. Under 30% is the usual target.',
        '',
        ...cards.map((card) => `${card.name}: ${money(card.balance)} at ${percentNumber(card.apr)}, minimum ${money(card.minimum)}${card.limit > 0 ? `, limit ${money(card.limit)}, utilization ${percentNumber(card.balance / card.limit * 100)}` : ''}`),
        ...(use
          ? [`Credit utilization = ${money(use.balance)} ÷ ${money(use.limit)} = ${percentNumber(use.ratio * 100)}${use.skipped ? `. ${use.skipped} ${use.skipped === 1 ? 'card is' : 'cards are'} left out` : ''}`]
          : ['No credit limit was entered, so utilization is not measured.']),
        `Monthly payment = ${money(budget)}`,
        value.paidOff ? `Payoff = ${formatDuration(value.payoffMonths)}` : `Still owed after 50 years = ${money(value.remaining)}`,
        `Total interest = ${money(value.totalInterest)}`,
        ...(suggested == null
          ? ['A 3-year payoff could not be calculated for these cards.']
          : [
              `Suggested payment = ${money(suggested)} to finish in 3 years${method === 'minimums' ? ' with avalanche' : ''}`,
              `Income to handle it = suggested payment / 36% = ${money(income)}`,
            ]),
        ...(warning ? ['', warning] : []),
        '',
        'The suggested income is the gross monthly income that keeps the 3-year payment at 36% of income, the common lending target.',
      ],
      summary: value.paidOff ? `${methodName} payoff ${formatDuration(value.payoffMonths)}` : `${methodName} balance grows`,
      raw: {
        paidOff: value.paidOff,
        payoffMonths: value.payoffMonths,
        remaining: value.remaining,
        totalInterest: value.totalInterest,
        totalPaid: value.totalPaid,
        suggestedPayment: suggested,
        suggestedIncome: income,
        utilization: use ? use.ratio : null,
        utilizationBalance: use ? use.balance : 0,
        utilizationLimit: use ? use.limit : 0,
        order: value.cards.map((card) => card.name),
      },
    },
  }
}

function computeDti(values) {
  const calc = getCalculator('dti')
  const { fieldErrors, numbers } = readFields(calc, values)
  const passive = []
  if (values.passiveMode === 'add') {
    let untitled = 0
    parseLines(normalizePassiveSources(values.passive), passiveBlank).forEach((row, index) => {
      const legacy = passiveKindLabels[row.kind] || ''
      const source = String(row.source || '').trim() || legacy
      const comment = String(row.comment || '').trim()
      const amountText = String(row.amount || '').trim()
      if (!source && !comment && !amountText) return
      if (source.length > 80) fieldErrors[`passive-${index}-source`] = 'Keep the source under 80 characters'
      if (comment.length > 80) fieldErrors[`passive-${index}-comment`] = 'Keep the comment under 80 characters'
      const parsed = readNumeric(row.amount, false)
      if (parsed.error) fieldErrors[`passive-${index}-amount`] = parsed.error
      else if (parsed.value < 0) fieldErrors[`passive-${index}-amount`] = 'Must be at least 0'
      else if (parsed.value > 1e12) fieldErrors[`passive-${index}-amount`] = 'Enter a smaller amount'
      if (fieldErrors[`passive-${index}-source`] || fieldErrors[`passive-${index}-comment`] || fieldErrors[`passive-${index}-amount`]) return
      if (!(parsed.value > 0)) return
      if (!source && !comment) untitled += 1
      const label = source && comment
        ? `${source} · ${comment}`
        : source || comment || (untitled === 1 ? 'Passive income' : `Passive income ${untitled}`)
      passive.push({ label, amount: parsed.value })
    })
  }
  const passiveTotal = passive.reduce((sum, row) => sum + row.amount, 0)
  const others = []
  const otherErrors = {}
  let untitled = 0
  parseLines(values.others, otherBlank).forEach((row, index) => {
    const comment = String(row.comment || '').trim()
    const amountText = String(row.amount || '').trim()
    if (!comment && !amountText) return
    if (comment.length > 80) otherErrors[`others-${index}-comment`] = 'Keep the comment under 80 characters'
    const parsed = readNumeric(row.amount, false)
    const amount = parsed.value
    if (parsed.error) otherErrors[`others-${index}-amount`] = parsed.error
    else if (parsed.value < 0) otherErrors[`others-${index}-amount`] = 'Must be at least 0'
    else if (parsed.value > 1e12) otherErrors[`others-${index}-amount`] = 'Enter a smaller amount'
    if (otherErrors[`others-${index}-comment`] || otherErrors[`others-${index}-amount`]) return
    if (!comment) untitled += 1
    others.push({
      label: comment || (untitled === 1 ? 'Other debts' : `Other debts ${untitled}`),
      amount,
    })
  })
  if (!fieldErrors.wages && numbers.wages !== undefined && numbers.wages + passiveTotal <= 0) {
    fieldErrors.wages = 'Enter income greater than zero'
  }
  if (Object.keys(fieldErrors).length) return fail({ ...fieldErrors, ...otherErrors })

  const wagesCarry = applyCarry(values, 'wages', numbers)
  const housingCarry = applyCarry(values, 'housing', numbers)
  const autoCarry = applyCarry(values, 'auto', numbers)
  const cardsCarry = applyCarry(values, 'cards', numbers)
  const subsCarry = applyCarry(values, 'subscriptions', numbers)
  const housing = numbers.housing
  const subscriptionPay = numbers.subscriptions
  const income = numbers.wages + passiveTotal
  const debtParts = [
    [housingCarry.carried ? `Housing · ${housingCarry.from}` : 'Housing', housing],
    [autoCarry.carried ? `Auto · ${autoCarry.from}` : 'Auto', numbers.auto],
    [cardsCarry.carried ? `Credit cards · ${cardsCarry.from}` : 'Credit cards', numbers.cards],
    ['Student loans', numbers.student],
    [subsCarry.carried ? `Subscriptions · ${subsCarry.from}` : 'Subscriptions', subscriptionPay],
    ...others.map((row) => [row.label, row.amount]),
  ]
  const debts = debtParts.reduce((sum, [, amount]) => sum + amount, 0)
  const ratio = debts / income
  const housingRatio = housing / income
  const tone = ratio <= 0.36 ? 'positive' : ratio > 0.43 ? 'negative' : undefined
  const stats = [
    { label: 'Wages', value: money(numbers.wages) },
  ]
  if (passiveTotal > 0) stats.push({ label: 'Passive income', value: money(passiveTotal), tone: 'positive' })
  stats.push(
    { label: 'Monthly income', value: money(income) },
    { label: 'Debt payments', value: money(debts), tone: debts > 0 ? 'negative' : undefined },
    { label: 'Housing ratio', value: percentNumber(housingRatio * 100) },
    { label: 'Suggested debt payment', value: money(income * 0.36) },
    { label: 'Suggested housing', value: money(income * 0.28) },
  )

  return {
    ok: true,
    result: {
      headline: {
        label: 'Debt-to-income',
        value: percentNumber(ratio * 100),
        detail: `${money(debts)} of monthly debt on ${money(income)} income`,
        tone,
      },
      stats,
      schedule: scheduleFromRows(
        [
          { key: 'line', label: 'Line', align: 'left' },
          { key: 'amount', label: 'Monthly', align: 'right' },
        ],
        [
          { line: 'Wages', amount: money(numbers.wages) },
          ...passive.map((row) => ({ line: row.label, amount: money(row.amount) })),
          { line: 'Income', amount: money(income) },
          ...debtParts.map(([label, amount]) => ({ line: label, amount: money(amount) })),
          { line: 'Debt payments', amount: money(debts) },
        ],
      ),
      formula: [
        'Debt-to-income = monthly debt payments / monthly income',
        'Monthly income = wages + passive income',
        'Housing ratio = housing payment / monthly income',
        '',
        carryLine('Wages', numbers.wages, wagesCarry),
        `Passive income = ${money(passiveTotal)}`,
        ...passive.map((row) => `${row.label} = ${money(row.amount)}`),
        `Monthly income = ${money(income)}`,
        carryLine('Housing', housing, housingCarry),
        carryLine('Auto', numbers.auto, autoCarry),
        carryLine('Credit cards', numbers.cards, cardsCarry),
        carryLine('Subscriptions', subscriptionPay, subsCarry),
        ...others.map((row) => `${row.label} = ${money(row.amount)}`),
        `Debt payments = ${money(debts)}`,
        `Debt-to-income = ${percentNumber(ratio * 100)}`,
        `Housing ratio = ${percentNumber(housingRatio * 100)}`,
        '',
        'A back-end ratio under 36% is a common lending target. 43% is a common upper line for a qualified mortgage.',
        `Suggested debt payment = 36% of income = ${money(income * 0.36)}`,
        `Suggested housing = 28% of income = ${money(income * 0.28)}`,
        'The 28% housing and 36% total-debt lines are the usual front-end and back-end lending targets.',
      ],
      summary: `Debt-to-income ${percentNumber(ratio * 100)}`,
      raw: {
        income,
        debts,
        ratio,
        housingRatio,
        housing,
        passive: passiveTotal,
        subscriptions: subscriptionPay,
        suggestedDebt: income * 0.36,
        suggestedHousing: income * 0.28,
      },
    },
    fieldErrors: otherErrors,
  }
}

function formatIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!match) return iso || ''
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date)
}

function formatMoneyCode(amount, code) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount)
  } catch {
    return `${plain(amount, 2)} ${code}`
  }
}

function formatQuote(n) {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1000) return plain(n, 2)
  if (n >= 1) return plain(n, 4)
  return plain(n, n >= 0.01 ? 4 : 6)
}

function computeExchange(values) {
  const calc = getCalculator('exchange')
  const { fieldErrors, numbers } = readFields(calc, values)
  requirePositive(fieldErrors, numbers, 'amount', 'Enter an amount greater than zero')
  const snapshot = getExchangeState()
  if (snapshot.status !== 'ready') {
    return fail(fieldErrors, snapshot.status === 'error' ? snapshot.error : 'Loading exchange rates…')
  }
  const from = values.from
  const to = values.to
  if (!snapshot.rates[from]) fieldErrors.from = 'Choose a currency'
  if (!snapshot.rates[to]) fieldErrors.to = 'Choose a currency'
  if (Object.keys(fieldErrors).length) return fail(fieldErrors)

  const rate = snapshot.rates[to] / snapshot.rates[from]
  const converted = numbers.amount * rate
  if (!Number.isFinite(converted) || Math.abs(converted) > 1e15) {
    return fail({}, 'This amount is too large to convert.')
  }

  const query = String(values.query || '').trim().toLowerCase()
  let listed = snapshot.currencies.filter((currency) => currency.code !== from && snapshot.rates[currency.code] > 0)
  if (query) {
    listed = listed.filter((currency) => currency.name.toLowerCase().includes(query) || currency.code.toLowerCase().includes(query))
  }
  listed = [
    ...listed.filter((currency) => currency.code === to),
    ...listed.filter((currency) => currency.code !== to),
  ]
  const rows = listed.length
    ? listed.map((currency) => {
        const pair = snapshot.rates[currency.code] / snapshot.rates[from]
        return {
          currency: `${currency.name} · ${currency.code}`,
          amount: formatMoneyCode(numbers.amount * pair, currency.code),
          rate: formatQuote(pair),
        }
      })
    : [{ currency: 'No matching currencies', amount: '', rate: '' }]

  return {
    ok: true,
    result: {
      headline: {
        label: snapshot.currencies.find((currency) => currency.code === to)?.name || to,
        value: formatMoneyCode(converted, to),
        detail: `1 ${from} = ${formatQuote(rate)} ${to} · ${formatIsoDate(snapshot.date)}`,
      },
      stats: [
        { label: 'Amount', value: `${formatMoneyCode(numbers.amount, from)}` },
        { label: `${from} to ${to}`, value: formatQuote(rate) },
        { label: `${to} to ${from}`, value: formatQuote(rate === 0 ? NaN : 1 / rate) },
        { label: 'Currencies', value: plain(snapshot.currencies.length, 0) },
      ],
      schedule: scheduleFromRows(
        [
          { key: 'pair', label: 'Exchange', align: 'left' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'rate', label: `Per 1 ${from}`, align: 'right' },
        ],
        [{
          pair: `${snapshot.currencies.find((currency) => currency.code === from)?.name || from} to ${snapshot.currencies.find((currency) => currency.code === to)?.name || to}`,
          amount: formatMoneyCode(converted, to),
          rate: formatQuote(rate),
        }],
      ),
      all: scheduleFromRows(
        [
          { key: 'currency', label: 'Currency', align: 'left' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'rate', label: `Per 1 ${from}`, align: 'right' },
        ],
        rows,
      ),
      formula: [
        'Converted = amount × (target per USD) / (source per USD)',
        '',
        `Amount = ${formatMoneyCode(numbers.amount, from)}`,
        `${from} per USD = ${formatQuote(snapshot.rates[from])}`,
        `${to} per USD = ${formatQuote(snapshot.rates[to])}`,
        `1 ${from} = ${formatQuote(rate)} ${to}`,
        `Converted = ${formatMoneyCode(converted, to)}`,
        '',
        `Rates are daily mid-market figures for ${formatIsoDate(snapshot.date)}. They refresh while this page is open.`,
      ],
      summary: `${formatMoneyCode(converted, to)}`,
      raw: {
        converted,
        rate,
        amount: numbers.amount,
        listed: listed.length,
      },
    },
  }
}

function subscriptionComment(row, index, fieldErrors) {
  const comment = String(row.comment || '').trim()
  if (comment.length > 80) fieldErrors[`services-${index}-comment`] = 'Keep the comment under 80 characters'
  return comment
}

function readSubscriptionPrice(row, index, fieldErrors) {
  const parsed = readNumeric(row.price, false)
  if (parsed.error) fieldErrors[`services-${index}-price`] = parsed.error
  else if (parsed.value < 0) fieldErrors[`services-${index}-price`] = 'Must be at least 0'
  else if (parsed.value > 1e12) fieldErrors[`services-${index}-price`] = 'Enter a smaller amount'
  return parsed.value
}

function computeSubscriptions(values) {
  const rows = parseLines(values.services, { service: 'custom', name: '', price: '', comment: '' })
  const fieldErrors = {}
  const picked = []
  rows.forEach((row, index) => {
    const comment = subscriptionComment(row, index, fieldErrors)
    if (row.service === 'custom') {
      const name = String(row.name || '').trim()
      const priceText = String(row.price || '').trim()
      if (!name && !priceText && !comment) return
      if (!name) fieldErrors[`services-${index}-name`] = 'Name this subscription'
      else if (name.length > 80) fieldErrors[`services-${index}-name`] = 'Keep the name under 80 characters'
      const price = readSubscriptionPrice(row, index, fieldErrors)
      if (!fieldErrors[`services-${index}-name`] && !fieldErrors[`services-${index}-price`] && !fieldErrors[`services-${index}-comment`]) {
        picked.push({ name, monthly: price, note: comment || 'Custom price' })
      }
      return
    }
    const service = subscriptionById(row.service)
    if (!service) {
      fieldErrors[`services-${index}-service`] = 'Choose a subscription'
      return
    }
    const quote = quoteSubscription(service, values.discount, values.billing)
    const typed = String(row.price || '').trim()
    let monthly = quote.monthly
    let note = comment || quote.note
    if (typed) {
      const price = readSubscriptionPrice(row, index, fieldErrors)
      if (!fieldErrors[`services-${index}-price`]) {
        monthly = price
        note = comment || 'Your price'
      }
    }
    if (!fieldErrors[`services-${index}-price`] && !fieldErrors[`services-${index}-comment`]) {
      picked.push({ name: service.name, monthly, note })
    }
  })
  if (Object.keys(fieldErrors).length) return fail(fieldErrors)
  const monthly = picked.reduce((sum, row) => sum + row.monthly, 0)
  const discountLabel = values.discount === 'student' ? 'Student' : values.discount === 'military' ? 'Military' : values.discount === 'responder' ? 'First responder' : 'Full price'
  return {
    ok: true,
    result: {
      headline: {
        label: 'Monthly total',
        value: money(monthly),
        detail: `${picked.length} ${picked.length === 1 ? 'subscription' : 'subscriptions'} · ${discountLabel}`,
      },
      stats: [
        { label: 'Yearly', value: money(monthly * 12) },
        { label: 'Count', value: String(picked.length) },
      ],
      schedule: scheduleFromRows(
        [
          { key: 'service', label: 'Service', align: 'left' },
          { key: 'monthly', label: 'Price', align: 'right' },
          { key: 'note', label: 'Note', align: 'left' },
        ],
        picked.length
          ? picked.map((row) => ({ service: row.name, monthly: money(row.monthly), note: row.note }))
          : [{ service: 'No subscriptions', monthly: money(0), note: '' }],
      ),
      all: subscriptionAll(values.discount, values.billing),
      formula: [
        'Monthly total = sum of each subscription at the selected price.',
        'A typed price replaces the list price. Clear it to use the list price again.',
        'Annual billing uses the yearly list price divided by 12.',
        '',
        ...picked.map((row) => `${row.name} = ${money(row.monthly)} (${row.note})`),
        `Monthly total = ${money(monthly)}`,
        `Yearly = ${money(monthly * 12)}`,
        '',
        'Prices are US list prices before tax. A service without a student, military, or first responder price stays at full price.',
      ],
      summary: `Subscriptions ${money(monthly)} a month`,
      raw: { monthly, yearly: monthly * 12, count: picked.length },
    },
  }
}

function subscriptionAll(discount, billing) {
  return scheduleFromRows(
    [
      { key: 'service', label: 'Service', align: 'left' },
      { key: 'plan', label: 'Plan', align: 'left' },
      { key: 'price', label: 'Price', align: 'right' },
      { key: 'note', label: 'Note', align: 'left' },
    ],
    subscriptionCatalog.map((service) => {
      const quote = quoteSubscription(service, discount, billing)
      return {
        service: `${service.group} · ${service.name}`,
        plan: service.plan,
        price: money(quote.monthly),
        note: quote.note,
      }
    }),
  )
}

const SCI_FUNCTIONS = ['asin', 'acos', 'atan', 'sqrt', 'sin', 'cos', 'tan', 'log', 'ln']

function tokenizeExpression(source) {
  const text = String(source || '')
    .replaceAll('×', '*')
    .replaceAll('÷', '/')
    .replaceAll('−', '-')
    .replaceAll('π', 'pi')
    .replaceAll('√', 'sqrt')
  const tokens = []
  let index = 0
  while (index < text.length) {
    const char = text[index]
    if (char === ' ') {
      index += 1
      continue
    }
    if ('+-*/()%^!'.includes(char)) {
      tokens.push(char)
      index += 1
      continue
    }
    if (/[a-z]/i.test(char)) {
      const name = /^[a-z]+/i.exec(text.slice(index))
      tokens.push(name[0].toLowerCase())
      index += name[0].length
      continue
    }
    const match = /^(\d+\.?\d*|\.\d+)/.exec(text.slice(index))
    if (!match) return null
    tokens.push(match[1])
    index += match[1].length
  }
  return tokens
}

function domainError() {
  const error = new Error('domain')
  error.domain = true
  throw error
}

function factorial(value) {
  if (!Number.isInteger(value) || value < 0 || value > 170) domainError()
  let result = 1
  for (let n = 2; n <= value; n += 1) result *= n
  return result
}

function evaluateTokens(tokens, angle) {
  let index = 0
  const peek = () => tokens[index]
  const eat = (token) => {
    if (tokens[index] !== token) return false
    index += 1
    return true
  }
  const degrees = angle === 'deg'
  function applyFn(name, value) {
    if (name === 'sin' || name === 'cos' || name === 'tan') {
      if (name === 'tan' && degrees) {
        const turned = Math.abs(value % 180)
        if (Math.abs(turned - 90) < 1e-8) domainError()
      }
      const radians = degrees ? value * Math.PI / 180 : value
      const result = name === 'sin' ? Math.sin(radians) : name === 'cos' ? Math.cos(radians) : Math.tan(radians)
      if (!Number.isFinite(result)) domainError()
      return result
    }
    if (name === 'asin' || name === 'acos' || name === 'atan') {
      if ((name === 'asin' || name === 'acos') && Math.abs(value) > 1) domainError()
      const radians = name === 'asin' ? Math.asin(value) : name === 'acos' ? Math.acos(value) : Math.atan(value)
      return degrees ? radians * 180 / Math.PI : radians
    }
    if (name === 'log' || name === 'ln') {
      if (!(value > 0)) domainError()
      return name === 'log' ? Math.log10(value) : Math.log(value)
    }
    if (name === 'sqrt') {
      if (value < 0) domainError()
      return Math.sqrt(value)
    }
    throw new Error('bad')
  }
  function parseExpression() {
    let left = parseTerm()
    while (peek() === '+' || peek() === '-') {
      const op = tokens[index]
      index += 1
      const right = parseTerm()
      left = op === '+' ? left + right : left - right
    }
    return left
  }
  function parseTerm() {
    let left = parseUnary()
    while (peek() === '*' || peek() === '/' || startsValue(peek())) {
      const op = peek() === '/' ? '/' : '*'
      if (peek() === '*' || peek() === '/') index += 1
      const right = parseUnary()
      if (op === '/' && right === 0) {
        const error = new Error('divide')
        error.divide = true
        throw error
      }
      left = op === '*' ? left * right : left / right
    }
    return left
  }
  function startsValue(token) {
    if (token == null) return false
    return token === '(' || /^[\d.]/.test(token) || token === 'pi' || token === 'e' || SCI_FUNCTIONS.includes(token)
  }
  function parseUnary() {
    if (eat('-')) return -parsePower()
    if (eat('+')) return parsePower()
    return parsePower()
  }
  function parsePower() {
    const left = parsePrimary()
    if (!eat('^')) return left
    const right = parseUnary()
    const value = left ** right
    if (!Number.isFinite(value)) domainError()
    return value
  }
  function finish(value) {
    if (eat('%')) value /= 100
    while (eat('!')) value = factorial(value)
    return value
  }
  function parsePrimary() {
    if (eat('(')) {
      const value = parseExpression()
      if (!eat(')')) throw new Error('bad')
      return finish(value)
    }
    const token = peek()
    if (SCI_FUNCTIONS.includes(token)) {
      index += 1
      if (!eat('(')) throw new Error('bad')
      const arg = parseExpression()
      if (!eat(')')) throw new Error('bad')
      return finish(applyFn(token, arg))
    }
    if (token === 'pi' || token === 'e') {
      index += 1
      return finish(token === 'pi' ? Math.PI : Math.E)
    }
    if (token == null || !/^[\d.]/.test(token)) throw new Error('bad')
    index += 1
    return finish(Number(token))
  }
  const value = parseExpression()
  if (index !== tokens.length || !Number.isFinite(value)) throw new Error('bad')
  return value
}

export function evaluateExpression(source, angle = 'rad') {
  const tokens = tokenizeExpression(source)
  if (!tokens) return { ok: false, error: 'Use numbers and + − × ÷.' }
  if (!tokens.length) return { ok: true, value: 0 }
  try {
    const value = evaluateTokens(tokens, angle)
    if (Math.abs(value) > 1e15) return { ok: false, error: 'This result is too large.' }
    return { ok: true, value }
  } catch (error) {
    if (error.divide) return { ok: false, error: 'Cannot divide by zero.' }
    if (error.domain) return { ok: false, error: 'That value is outside the function.' }
    return { ok: false, error: 'Finish the expression.' }
  }
}

function previewExpression(source, angle) {
  let text = String(source || '').trim()
  const full = evaluateExpression(text, angle)
  if (full.ok || full.error === 'Cannot divide by zero.' || full.error === 'This result is too large.' || full.error === 'That value is outside the function.') return full
  while (/([+\-*/^(]|asin|acos|atan|sqrt|sin|cos|tan|log|ln)$/.test(text)) {
    text = text.replace(/([+\-*/^(]|asin|acos|atan|sqrt|sin|cos|tan|log|ln)$/, '').trim()
  }
  if (!text) return { ok: true, value: 0 }
  return evaluateExpression(text, angle)
}

function formatCalcNumber(value) {
  const rounded = Math.round(value * 1e10) / 1e10
  return String(rounded)
}

function expressionResult(expression, angle) {
  const evaluated = expression ? previewExpression(expression, angle) : { ok: true, value: 0 }
  if (!evaluated.ok) return fail({ expression: evaluated.error })
  const shown = formatCalcNumber(evaluated.value)
  return { ok: true, shown, value: evaluated.value }
}

const incomePay = {
  hourly: { when: 'an hour', slice: 'Each hour', column: 'Hourly' },
  weekly: { perYear: 52, when: 'a week', slice: 'Each week', column: 'Weekly' },
  biweekly: { perYear: 26, when: 'every two weeks', slice: 'Each paycheck', column: 'Biweekly' },
  monthly: { perYear: 12, when: 'a month', slice: 'Each month', column: 'Monthly' },
  annual: { perYear: 1, when: 'a year', slice: 'Each year', column: 'Annual' },
}

function percentSchedule(income, perYear, percent, column) {
  const marks = [10, 20, 30, 50]
  if (!marks.includes(percent)) marks.push(percent)
  marks.sort((a, b) => a - b)
  const columns = [{ key: 'percent', label: 'Percent', align: 'left' }]
  if (perYear !== 1) columns.push({ key: 'pay', label: column, align: 'right' })
  columns.push({ key: 'year', label: 'Per year', align: 'right' })
  return scheduleFromRows(
    columns,
    marks.map((mark) => {
      const slice = income * mark / 100
      return {
        percent: `${Number.isInteger(mark) ? String(mark) : plain(mark, 2)}%${mark === percent ? ' · you' : ''}`,
        pay: money(slice),
        year: money(slice * perYear),
      }
    }),
  )
}

function computePercent(values) {
  const calc = getCalculator('percent')
  const { fieldErrors, numbers } = readFields(calc, values)
  const hourly = values.paid === 'hourly'
  requirePositive(fieldErrors, numbers, 'income', 'Enter an income greater than zero')
  if (hourly) {
    requirePositive(fieldErrors, numbers, 'hours', 'Enter hours greater than zero')
    requirePositive(fieldErrors, numbers, 'weeks', 'Enter weeks greater than zero')
  }
  if (Object.keys(fieldErrors).length || numbers.percent === undefined) return fail(fieldErrors)

  const paid = incomePay[values.paid] || incomePay.annual
  const perYear = hourly ? numbers.hours * numbers.weeks : paid.perYear
  const slice = numbers.income * numbers.percent / 100
  const annualShare = slice * perYear
  const annualIncome = numbers.income * perYear
  const percentLabel = percentNumber(numbers.percent, Number.isInteger(numbers.percent) ? 0 : 2)
  const stats = []
  if (hourly) {
    stats.push(
      { label: 'Each hour', value: money(slice) },
      { label: 'Each week', value: money(slice * numbers.hours) },
      { label: 'Left over each week', value: money((numbers.income - slice) * numbers.hours) },
    )
  } else if (perYear !== 1) stats.push({ label: paid.slice, value: money(slice) })
  else stats.push({ label: 'Each month', value: money(annualShare / 12) })
  if (!hourly) stats.push({ label: perYear === 1 ? 'Left over' : 'Left over this pay', value: money(numbers.income - slice) })
  stats.push({ label: 'Left over a year', value: money(annualIncome - annualShare) })
  const formula = hourly
    ? [
        'Share = hourly rate × percent / 100',
        'Annual total = share × hours per week × weeks per year',
        '',
        `hourly rate = ${money(numbers.income)}`,
        `percent = ${percentLabel}`,
        `share = ${money(slice)} an hour`,
        `hours per week = ${plain(numbers.hours, Number.isInteger(numbers.hours) ? 0 : 2)}`,
        `weeks per year = ${plain(numbers.weeks, Number.isInteger(numbers.weeks) ? 0 : 2)}`,
        `annual total = ${money(annualShare)}`,
      ]
    : [
        'Share = income × percent / 100',
        'Annual total = share × paychecks in a year',
        'Weekly uses 52, biweekly uses 26, monthly uses 12, and annual uses 1.',
        '',
        `income = ${money(numbers.income)} ${paid.when}`,
        `percent = ${percentLabel}`,
        `share = ${money(slice)}`,
        `paychecks = ${perYear}`,
        `annual total = ${money(annualShare)}`,
      ]
  return {
    ok: true,
    result: {
      headline: {
        label: 'Annual total',
        value: money(annualShare),
        detail: `${percentLabel} of ${money(numbers.income)} ${paid.when}`,
      },
      stats,
      schedule: percentSchedule(numbers.income, perYear, numbers.percent, paid.column),
      formula,
      summary: `${percentLabel} totals ${money(annualShare)} a year`,
      raw: {
        percent: numbers.percent,
        perYear,
        paycheckShare: slice,
        annualIncome,
        annualShare,
        remaining: numbers.income - slice,
        remainingAnnual: annualIncome - annualShare,
        ...(hourly ? { hours: numbers.hours, weeks: numbers.weeks, weeklyShare: slice * numbers.hours } : {}),
      },
    },
  }
}

function computeCalc(values) {
  const expression = String(values.expression || '').trim()
  const solved = expressionResult(expression)
  if (!solved.ok) return solved
  return {
    ok: true,
    result: {
      headline: { label: 'Result', value: solved.shown, detail: expression || '0' },
      stats: [
        { label: 'Expression', value: expression || '0' },
      ],
      schedule: scheduleFromRows(
        [
          { key: 'line', label: 'Line', align: 'left' },
          { key: 'value', label: 'Value', align: 'right' },
        ],
        [{ line: expression || '0', value: solved.shown }],
      ),
      formula: [
        '× and ÷ happen before + and −. Parentheses go first.',
        'A percent sign divides that number by 100.',
        '',
        `${expression || '0'} = ${solved.shown}`,
      ],
      summary: solved.shown,
      raw: { value: solved.value, text: solved.shown },
    },
  }
}

function computeScientific(values) {
  const expression = String(values.expression || '').trim()
  const angle = values.angle === 'rad' ? 'rad' : 'deg'
  const solved = expressionResult(expression, angle)
  if (!solved.ok) return solved
  const angleLabel = angle === 'deg' ? 'Degrees' : 'Radians'
  return {
    ok: true,
    result: {
      headline: { label: 'Result', value: solved.shown, detail: `${expression || '0'} · ${angleLabel}` },
      stats: [
        { label: 'Expression', value: expression || '0' },
        { label: 'Angle', value: angleLabel },
      ],
      schedule: scheduleFromRows(
        [
          { key: 'line', label: 'Line', align: 'left' },
          { key: 'value', label: 'Value', align: 'right' },
        ],
        [{ line: expression || '0', value: solved.shown }],
      ),
      formula: [
        'Powers and roots happen before × and ÷, which happen before + and −.',
        'sin, cos, tan, asin, acos, and atan use the selected angle.',
        'log is base 10. ln is natural log. n! is a factorial of a whole number.',
        'π is pi and e is the base of the natural log. A percent sign divides that number by 100.',
        '',
        `${expression || '0'} = ${solved.shown}`,
        `Angle = ${angleLabel}`,
      ],
      summary: solved.shown,
      raw: { value: solved.value, text: solved.shown, angle },
    },
  }
}
