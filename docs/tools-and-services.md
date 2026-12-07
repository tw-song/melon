# Tools and services

Melon is a browser page. The running app does not install a framework, and it does not talk to a Melon server. The pieces below are what it does use.

## Languages

**HTML** is the page structure in `content/index/index.html`. Tags such as `header`, `main`, and `button` are the regions of the screen.

**CSS** is the look in `content/css/app.css`. It sets the dark background, the columns, the form, and the print layout.

**JavaScript** is the behavior in `content/js/`. Each file is a module: it `export`s the functions other files may use, and `import`s the ones it needs. The browser in `Melon.html` does not see those modules. `build.py` stitches them into one script.

**Python 3** runs only on your computer, and only when you build. `build.py` reads `content/`, follows the imports from `js/app.js`, wraps each module so it can run without `import`, and writes `Melon.html` and `index.html`.

## Commands

From the project folder:

```sh
python3 build.py
```

That refreshes the two HTML files. Open `Melon.html` in a browser, or serve the folder if the browser blocks a `file://` page:

```sh
python3 -m http.server 5173 --bind 127.0.0.1
```

`content/package.json` also records three scripts for a machine that has Node.js:

```sh
npm test
npm run build
npm start
```

`npm test` runs `calculators.test.js`, `report.test.js`, and `workbook.test.js` with Node’s built-in test runner. `npm run build` is the same `python3 build.py` command. `npm start` is the same local server on port 5173. Node is optional. The published site does not need it.

## Browser features

**localStorage** keeps the key `finance.v1`: the open calculator, every input, the saved results, the sidebar and result toggles, and `editedAt` for mortgage and rent. Cookies are too small for that list, so Melon uses localStorage. Private browsing can refuse the write. The page then keeps working for the current visit and leaves storage alone.

**The print dialog** is the PDF path. `report.js` writes an HTML report into a hidden frame, and the browser prints it.

**A download link** is the Excel path. `workbook.js` builds the `.xlsx` bytes, and the browser saves the file.

**fetch** is used by Exchange only. Two public endpoints are called together:

- `https://api.frankfurter.dev/v2/currencies` for the currency names
- `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json` for the USD rates

A successful response is remembered for 30 minutes. The other calculators never call the network.

**clipboard** is used by the Copy button on a result.

**location.hash** puts the open calculator in the address, such as `#mortgage`, so a link can open that calculator.

## GitHub

**Git** stores the history. The branch people publish is `main`.

**GitHub** hosts the repository at [https://github.com/tw-song/melon](https://github.com/tw-song/melon).

**GitHub Pages** serves the files on `main` from the repository root. The public address is [https://tw-song.github.io/melon/](https://tw-song.github.io/melon/). There is no separate build machine in GitHub Actions. The committed `Melon.html` is the site, so a source change has to be rebuilt before it is published.

## What is not in the stack

The page does not use React, Vite, a database, an account system, or an analytics script. Excel is written by `workbook.js`, not by a spreadsheet package. Tests use Node’s own test runner, not a downloaded test library.
