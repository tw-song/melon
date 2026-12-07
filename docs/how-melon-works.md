# How Melon works

Melon is a set of calculators for money. You type numbers, and the result updates beside the form. The whole app is one web page. It does not ask you to sign in, and it does not send your numbers to a Melon server.

Your typing stays in this browser under the name `finance.v1`. A first visit, with nothing saved yet, starts with empty amount fields. A later visit on the same browser restores what you typed, which calculator was open, whether the sidebar and the result panel were open, and up to 30 saved results.

Opening the file on your computer and opening [https://tw-song.github.io/melon/](https://tw-song.github.io/melon/) are two different places. Each one keeps its own saved numbers.

## The screen

The top bar has four controls and one link.

- **Toggle sidebar** shows or hides the list of calculators. On a Mac the shortcut is ⌘B. On Windows and Linux it is Ctrl+B.
- **Melon** opens a small menu with three dates: created on March 26, 2026, published on October 18, 2026, and updated on November 26, 2026.
- **Toggle result** shows or hides the result panel on the right.
- **About Me** opens [https://tw-song.github.io/biography/#home](https://tw-song.github.io/biography/#home) in a new tab.
- **Search** opens a list of calculators and actions. The shortcut is ⌘K, or Ctrl+K.

The left edge has two icons. The grid is the calculator list. The clock is the list of saved results.

The middle is the form for the calculator you picked. The right side is the result: a headline, a chart when the calculator has one, and a few labeled numbers. The bottom bar repeats the short summary and the two shortcuts.

Every result ends with the line “Estimate for planning. Not financial advice.”

## The calculators

The sidebar groups them like this.

**Growth**

- Compound interest projects a starting amount with a rate and regular additions.
- Return turns a starting amount, an ending amount, and a length of time into a rate of gain or loss.

**Borrowing**

- Credit card keeps one shared list of cards and shows it three ways. Credit cards shows the name, balance, limit, APR, and minimum. Methods shows avalanche, snowball, or minimums, plus the monthly payment, name, balance, APR, and minimum. Utilization shows the name, balance, and limit. A column you cannot see is still stored. Editing a column you can see writes the same card. Utilization is the balances of cards that have a limit, divided by those limits. A blank limit is left out. Under 30% is the usual target. A balance above its limit still calculates, and the result warns you. Each tab checks only the numbers it uses, so a bad APR on a hidden field does not block Utilization, and a bad limit on a hidden field does not block Methods.
- Debt to income compares monthly debt payments with wages and any other income you type. Wages are a field on this calculator.
- Mortgage estimates a home loan payment, interest, and payoff.
- Rent adds rent, fees, and the length of the stay.

**Spending**

- Sales tax adds state tax, optional local tax, and a list of items.
- Subscriptions prices common streaming, music, membership, fitness, storage, and tool plans, including a student, military, or first-responder price when that plan publishes one. You can also type a custom service.

**Planning**

- Savings goal estimates the monthly amount, or the time, to reach a target.
- Percentage takes a share of pay. Pay can be yearly, monthly, weekly, or hourly.

**Net worth**

- Capital diminishing applies a declining-balance rate each year. The presets follow IRS Publication 946 (2025): technology, clothing, vehicles, and appliances at 40%, furniture and equipment at 28.57%, and land improvements at 10%. Custom lets you type a rate. The starting choice is Custom at 20%. This is a planning estimate, not a tax form.
- Net worth adds assets and subtracts debts and bills.

**Currency**

- Exchange converts an amount between currencies. The names come from [Frankfurter](https://www.frankfurter.app/). The rates come from the [fawazahmed0 currency API](https://github.com/fawazahmed0/exchange-api) on jsDelivr. Melon refreshes them about every 30 minutes, and again when you return to the tab. If the network fails and no rates are stored yet, the form says the rates are unavailable.

**Scientific** and **Tools**

- Scientific evaluates expressions such as `sin(30)` and `2^10`. You choose degrees or radians.
- Calculator evaluates everyday arithmetic, such as `40*25`.

## Buttons on a calculator

**Examples** fills the form with a named sample. **Reset** clears the calculator you are looking at. **Reset all** clears every calculator.

**Save** stores the current result in the Saved list when the inputs are valid. The button flashes “Saved” for a moment. It does not download a file.

**PDF** and **Excel** sit beside Save. Each one stores the same result in Saved, then makes a file. PDF opens the browser print dialog. Excel downloads a `.xlsx` workbook. Both buttons stay off until the calculation is valid. Saved holds at most 30 results. A new one pushes the oldest one out.

From Saved you can open a master file. You pick which saved results to include, and which parts: inputs, result, schedule, and formula. That dialog is the place for a schedule or a formula. The main screen shows the result beside the form.

## What a calculator object is

Each calculator in `content/js/calculators.js` is one object in the `calculators` list. It has an `id`, a `name`, a `group`, a short `description`, `defaults`, `examples`, `fields`, and a `compute` function.

`compute` reads the typed strings and returns either a result or an error. A result can include a headline, stats, a summary, a formula, a schedule, and a chart. The screen calls `compute` again on every edit, so the result stays in step with the form.

A field can be a number, text, a segment (a row of choices), a select menu, a searchable combo, a slider, a span of years/months/days, a list of lines, or a keypad. `showIf` hides a field for the current choices and leaves the stored value in place.
