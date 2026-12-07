# Making the app

This page is the process used to build Melon. The click-by-click recipe is in [Build it from scratch](build-from-scratch.md).

The Melon button records the project as created on March 26, 2026, published on October 18, 2026, and updated on November 26, 2026. The saved Git history starts on October 18, 2026, with `Initialize project`, and continues through the release the same day. Later commits adjust the screen and the inputs. On November 26, 2026, two commits make the browser page the app people open and keep each visitor’s inputs on that browser:

- `Open Melon in the browser and keep each visitor's inputs on their device.`
- `Keep each visitor's inputs and saved calculations in the browser.`

Each commit is one stored snapshot of the whole project.

## 1. Name the job of the app

Melon calculates everyday money questions in one page. A person picks a calculator, types numbers, and reads the result next to the form. The numbers stay on that browser.

## 2. Put the source in one folder

`content/` holds everything a person edits: the page shell, the stylesheet, the icons, and the JavaScript modules. `build.py` is the only build step. It writes one `Melon.html` that opens with no install, and a tiny `index.html` so the site root can forward to that file.

That split matters. The modules can `import` each other while you work. The published file cannot, because it has to open from a disk or from GitHub Pages as a single page. The build walks the imports, wraps each module, and inlines the CSS and the melon icon.

## 3. Separate the math from the screen

The money rules live in `simulate.js`, `subscriptions.js`, and the `compute` functions in `calculators.js`. The screen lives in `app.js`. Reports and spreadsheets live in `report.js` and `workbook.js`. Formatting lives in `format.js` and `fields.js`.

A calculator is data plus one function: id, name, group, fields, defaults, examples, and `compute`. Adding a calculator means adding one object to the list and, when the math is new, a function beside the others. The sidebar reads the `group` field, so a new group name shows up once a calculator uses it.

## 4. Draw the screen around one form

The page is a top bar, a calculator list, a form, a result panel, and a status bar. Search and the master file are dialogs on top of that. The form is rebuilt from the field list every time the inputs change. Hidden fields stay in storage. The result panel is the only live readout. A schedule or a formula is written into a saved snapshot and shown when you print or export.

## 5. Keep the first visit empty

Sample numbers live on each calculator as `defaults` and `examples`. They fill the form when you pick an example or restore a saved result. A brand-new visit does not copy those samples into the inputs. `blankInputs()` clears amounts, text, keypads, and line items, and it keeps choice controls such as a segment or a select on their normal setting. `load()` starts from that blank set and copies saved strings on top. `boot()` does not write storage until you edit, save, or reset.

Saved results are capped at 30. PDF and Excel call the same `recordSnapshot()` that Save uses, so the file and the history match.

## 6. Check the rules, then check the page

`calculators.test.js`, `report.test.js`, and `workbook.test.js` check the math, the printed HTML, and the workbook with Node’s test runner. On a machine with Node:

```sh
npm test
```

Then rebuild and click through the page: an empty first visit, a typed value that survives reload, Save, PDF, Excel, and a calculator whose fields hide and show.

## If you add something next

1. Put a new money rule in `simulate.js` or `subscriptions.js` when more than one calculator needs it. Otherwise keep it inside that calculator’s `compute`.
2. Add the calculator object, or the new field, in `calculators.js`.
3. Let `app.js` grow only when the whole page must remember something new.
4. Add or extend a `.test.js` file beside the rule.
5. Run `python3 build.py`. Run `npm test` when Node is available.
6. Click the new path in the browser, including the empty form and a form that already has a saved value.
7. Update the guide in `docs/` that the change affects.
