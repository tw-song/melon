# Build Melon from scratch

These steps recreate the app from an empty folder. The finished files in this repository are the reference for each step. Follow them in order. After any edit under `content/`, run `python3 build.py` before you open `Melon.html`.

You need Python 3. Node.js is useful for the tests and is optional for the page itself.

## 1. Start the project

```sh
mkdir melon
cd melon
git init
```

Create `.gitignore` with these lines:

```
.DS_Store
__pycache__/
*.pyc
.vite/
dist/
node_modules/
```

Create the folders `content/index`, `content/css`, `content/icons`, `content/js`, and `docs`.

## 2. Write the page shell

Create `content/index/index.html`. Give it a top bar, a view strip, a sidebar, a form, a result panel, a status bar, a master-file dialog, and a search dialog. Point the icon and the stylesheet at `../icons/melon.svg` and `../css/app.css`. End the body with:

```html
<script type="module" src="../js/app.js"></script>
```

`build.py` looks for those exact link and script lines and replaces them. Keep the melon picture tag as `src="../icons/melon.svg"` so the build can inline it.

Add `content/icons/melon.svg` and `content/icons/favicon.ico`.

## 3. Write the stylesheet

Create `content/css/app.css`. Lay the page out as a dark full-height app: a fixed top bar, a row for the view icons and the sidebar, a form column, and a result column. Include a print style that keeps the report readable on paper. The finished `app.css` in this repo is the target.

## 4. Add the small shared modules

Create these files with no imports of their own, except where noted.

1. `content/js/html.js` exports `escapeHtml`. Every string that is placed into HTML goes through it.
2. `content/js/format.js` exports money, percents, loose number parsing, and date helpers such as `addMonths` and `timeAgo`.
3. `content/js/icons.js` exports `icon(name, size)`. It returns a small SVG string for names such as `grid`, `clock`, and `credit`.
4. `content/js/fields.js` imports `format.js` and exports helpers that turn a field plus its stored strings into display text.
5. `content/js/chart.js` imports `format.js` and `html.js` and exports `renderChart`. It returns an SVG line chart, or an empty string when there is nothing to draw.

Check: a tiny HTML page can import `escapeHtml` and `money` and print a safe dollar amount. You will delete that scratch page. It is not part of Melon.

## 5. Add the money engines

1. `content/js/simulate.js` exports `projectCompound`, `amortize`, `payOffCards`, `monthsToGoal`, `paymentForTarget`, and `projectMonthly`. These functions take numbers and return rows or a payoff. They do not read the page.
2. `content/js/subscriptions.js` exports the plan catalog and `quoteSubscription`. A missing student, military, or first-responder price stays at the full price.

Check: call `projectCompound` from a scratch script with a starting amount, a rate, and a few years, and confirm the balance grows.

## 6. Add the calculator list

Create `content/js/calculators.js`. It imports `format.js`, `simulate.js`, and `subscriptions.js`.

Export `calculators`, an array. Each item has `id`, `name`, `group`, `icon`, `description`, `defaults`, `examples`, `fields`, and `compute`. Build them in this order:

1. Compound interest and Return, group Growth.
2. Credit card, Debt to income, Mortgage, and Rent, group Borrowing. Credit card uses one `cards` list and a `view` of `cards`, `methods`, or `utilization`. Columns use `showIf` so a hidden value stays stored. `readCards` checks the limit on the card and utilization views, and checks the APR and minimum on the card and methods views.
3. Sales tax and Subscriptions, group Spending.
4. Savings goal and Percentage, group Planning.
5. Capital diminishing and Net worth, group Net worth. Diminishing presets are technology, clothing, vehicles, and appliances at 40%, furniture and equipment at 28.57%, land improvements at 10%, and Custom. The default asset is `custom` with rate `20`.
6. Exchange, group Currency. It reads rates that `app.js` will load later through `setExchangeRates`.
7. Calculator, group Tools, and Scientific, group Scientific. Both use a keypad field. Scientific adds degrees or radians and functions such as `sin` and `sqrt`.

Also export `blankInputs`, `getCalculator`, `isCalcId`, `visibleFields`, and `fieldsForReport`. `blankInputs` clears amounts and text and keeps segment and select defaults.

Check: `getCalculator('compound').compute` with a filled input object returns `ok: true` and a headline.

## 7. Add reports

1. `content/js/report.js` builds a printable HTML document from saved entries. It can include inputs, the result, the schedule, the formula, and the chart.
2. `content/js/workbook.js` builds a real `.xlsx` file. An xlsx file is a zip of XML parts. `workbookFile` writes those parts. It does not call a spreadsheet library.

Check: a workbook built from one compound-interest entry opens in a spreadsheet app and shows the inputs and the result.

## 8. Add the screen

Create `content/js/app.js`. Import the chart, calculators, `timeAgo`, `escapeHtml`, `icon`, `reportDocument`, and the workbook helpers.

Keep one `state` object: the open calculator id, `inputs` from `blankInputs()`, `snapshots`, whether the sidebar and results are open, and the dialog flags.

`boot()` does this:

1. `load()` reads `localStorage` key `finance.v1`. If the key is missing, return and leave the inputs blank. If it exists, overlay saved strings onto `blankInputs()`. Keep at most 30 snapshots.
2. Honor a hash such as `#rent` when it names a calculator.
3. Bind clicks and keys. ⌘K or Ctrl+K opens search. ⌘B or Ctrl+B toggles the sidebar. Escape closes the open dialog.
4. Draw the calculator list, the form, and the result.
5. Call `loadExchangeRates()`, then repeat it every 30 minutes and when the tab becomes visible.

`persist()` writes the state after an edit, a save, a reset, or a sidebar toggle. It does not run from `boot()` by itself.

The form buttons are Examples, Reset, Reset all, Save, PDF, and Excel. Save, PDF, and Excel stay disabled when `compute` is not ok. PDF and Excel call `recordSnapshot()` and then `downloadSnapshots`. PDF prints. Excel downloads.

Check: `python3 build.py`, open the page, type a compound-interest amount, reload, and see the same amount.

## 9. Add the builder

Create `build.py` at the project root. It should:

1. Start at `content/js/app.js` and follow every `import` until every module is listed once, dependencies first.
2. Strip `import` and `export`, wrap each file in a function, and return its exports.
3. Inline `app.css` and the melon SVG.
4. Refuse to finish if the page still contains `../` or `type="module"`.
5. Write `Melon.html` and a short `index.html` that runs `location.replace("Melon.html" + location.search + location.hash)`.

The finished `build.py` in this repo is the target.

Check: open `Melon.html` and confirm the form works with the network disconnected, except Exchange.

## 10. Add tests

Create `content/package.json` with `"type": "module"` and a test script:

```json
"test": "node --test js/calculators.test.js js/report.test.js js/workbook.test.js"
```

Put the tests next to the modules. Cover at least: compound growth, a mortgage payment, credit-card payoff with `view: 'methods'`, utilization with `view: 'utilization'`, a shared card edit, a report that contains the headline, and a workbook whose bytes start with the ZIP header `PK`.

```sh
npm test
python3 build.py
```

## 11. Publish

1. Create a GitHub repository named `melon`.
2. Commit the source, `build.py`, the generated `Melon.html` and `index.html`, and `docs/`. Leave `node_modules` and `__pycache__` untracked.
3. Push `main`.
4. In the repository settings, set GitHub Pages to deploy from the `main` branch at the root.
5. Open `https://<your-name>.github.io/melon/`. This project’s address is [https://tw-song.github.io/melon/](https://tw-song.github.io/melon/).

The published site has its own empty storage. Numbers you typed on your computer stay on your computer.

## When a later change is added

1. Change the module that owns the rule, and extend its test.
2. Run `python3 build.py`, and `npm test` when Node is available.
3. Click the path in the browser, including an empty form and a reload after typing.
4. Update the guide in `docs/` that the change affects. A new button belongs in `how-melon-works.md`. A new file belongs in `file-hierarchy.md`. A new command or web service belongs in `tools-and-services.md`. A new layer belongs in `making-the-app.md`. A new from-scratch step belongs in this file.
5. Commit `content/` and the rebuilt HTML together, so the published page matches the source.
