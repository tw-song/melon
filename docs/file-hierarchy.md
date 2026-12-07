# File hierarchy

The project has two layers. `content/` is the source you edit. `Melon.html` and `index.html` are the pages `build.py` writes from that source. Edit `content/`, then run `python3 build.py`.

```
melon/
  README.md                 short page GitHub shows
  build.py                  turns content/ into one HTML file
  Melon.html                the app, generated
  index.html                sends / to Melon.html, generated
  .gitignore                files Git should ignore
  .cursor/rules/
    update-docs.mdc         tells later edits to update these guides
  docs/                     these guides
  content/
    index/index.html        the page shell
    css/app.css             the layout and colors
    icons/melon.svg         the melon mark
    icons/favicon.ico       the small browser icon
    package.json            the test command
    js/                     the program
```

`node_modules/`, `dist/`, `__pycache__/`, and `.DS_Store` are ignored. They are not part of the app.

## The page shell

`content/index/index.html` is the skeleton: the top bar, the sidebar, the form, the result panel, the status bar, the search dialog, and the master-file dialog. It links the stylesheet and starts `js/app.js`. `build.py` replaces those links with the CSS and the JavaScript written into the page, and it replaces the melon picture with the SVG data.

`index.html` at the project root is a few lines. GitHub Pages opens `/` on that file, and the file sends the browser to `Melon.html`, keeping any search text or hash.

## Who calls whom

An arrow means “this file imports that file.” The screen does not own the math. The math does not draw the screen.

```
app.js
  ├── calculators.js
  │     ├── format.js
  │     ├── simulate.js
  │     └── subscriptions.js
  ├── chart.js
  │     ├── format.js
  │     └── html.js
  ├── format.js
  ├── html.js
  ├── icons.js
  ├── report.js
  │     ├── chart.js
  │     ├── calculators.js
  │     ├── fields.js
  │     └── html.js
  └── workbook.js
        ├── calculators.js
        └── fields.js
              └── format.js
```

`calculators.test.js`, `report.test.js`, and `workbook.test.js` sit beside the files they check. The built page does not include them. `build.py` starts at `js/app.js` and follows imports, so a test file is left out.

## What each JavaScript file does

| File | Job |
| --- | --- |
| `app.js` | Draws the screen, reads and writes `localStorage`, saves results, and starts PDF and Excel downloads. `boot()` runs when the page opens. |
| `calculators.js` | The list of calculators, the blank starting values, and each `compute` function. |
| `simulate.js` | The repeated money steps: compound growth, a mortgage table, paying cards down, and a savings goal. |
| `subscriptions.js` | The catalog of named plans and the price for a discount or a yearly bill. |
| `format.js` | Turns numbers into money, percents, and dates. |
| `fields.js` | Turns a stored field into the text a report or a spreadsheet cell should show. |
| `html.js` | Escapes text so a typed `<` cannot become HTML. |
| `icons.js` | The small SVG drawings for the sidebar and the activity icons. |
| `chart.js` | Draws the line chart in the result panel and in a printed report. |
| `report.js` | Builds the HTML document that the browser prints as a PDF. |
| `workbook.js` | Builds the `.xlsx` file as a zip of spreadsheet XML. No spreadsheet library is involved. |

## How a click reaches the math

1. You change an input. `app.js` stores the string on `state.inputs` for the open calculator and calls `persist()`.
2. `computeCurrent()` calls that calculator’s `compute` function.
3. `compute` uses `simulate.js`, `format.js`, or `subscriptions.js` when it needs them, and returns a result or field errors.
4. `app.js` paints the result panel and the status bar.
5. Save, PDF, and Excel call `recordSnapshot()`, which copies the inputs and the result into `state.snapshots` and stores that list.

Credit card is one calculator, `creditcard`, with one `cards` value. The view field chooses which columns are visible. The same stored cards feed all three views.

Mortgage and rent remember `editedAt`. Debt to income uses that time, through `setProgramContext`, to carry the housing payment from the form you edited more recently. It can also carry a credit-card payment and a subscriptions total when those calculators have numbers.
