# Portfolio

Personal portfolio site — [databergin.vercel.app](https://databergin.vercel.app)

Built with [Vite](https://vite.dev) and TypeScript. The page that ships is plain HTML, CSS and JS with no runtime dependencies.

## Pages

- `index.html` is the home page: a lead case study, the other case studies with their main charts, three smaller projects, and contact links.
- `work/retro-stock-predictor.html` is a case study of RetroStockPredictor's backtest.
- `work/betting-agents.html` is a case study of Betting-Agents, a betting model scored against the odds.
- `work/arxiv-search.html` is a case study of searching arXiv papers with keyword, neural and language models. The home page features it.
- `work/legal-search.html` is a case study of a team project on the COLIEE 2026 legal search tasks.
- `work/ufc-styles.html` is a case study of a statistics project on UFC fighting styles, done in R.

To add a case study, create `work/<name>.html`, add it to `input` in `vite.config.ts`, and add it to the home page with its chart. Each case study ends with a link to the next one, so update those too.

## Development

Use Node 22.18 or newer. The build also runs on Node 20.19, but `npm run lint` and `npm run check` need 22.18+ because the lint rules are TypeScript files that Node loads directly.

```bash
npm install
npm run dev       # local dev server
npm run build     # typecheck, then production build into dist/
npm run preview   # serve the production build locally
npm run check     # lint + typecheck
```

Deployed on Vercel. `vercel.json` pins the Vite preset and the `dist/` output directory.

## Design

The site is styled like a data report: white page, one typeface (Inter, self-hosted), thin rules, tables and charts.

- In charts, blue marks a project's own result and grey marks context. The colours are in `src/styles/tokens.css`.
- `src/charts.ts` draws the charts as SVG at their real width, so text stays readable on a phone. Each one works with a mouse, touch or the arrow keys. A chart goes wherever an element has a `data-chart` attribute.
- The text and tables work without JavaScript. The charts need it.
- `public/og.png`, `public/og-arxiv-search.png`, `public/og-betting-agents.png`, `public/og-legal-search.png` and `public/og-ufc-styles.png` are 1200x630 pictures of the lead charts. Regenerate them if those charts change.

## Case study data

Chart data comes from `src/data/backtest.json`, written by `analysis/retro-stock-predictor/audit.py`. The figures in the page text are typed by hand, so check them if you re-run it. The script needs a RetroStockPredictor checkout with its Python dependencies and [this S&P 500 price file](https://raw.githubusercontent.com/plotly/datasets/master/all_stocks_5yr.csv). Usage is at the top of the script.

The Betting-Agents figures are copied from that project's private repo (`metrics/` and `context/HISTORY.md`), so they can't be reproduced from here. The legal search figures come from the README of [coliee_487](https://github.com/grAceKalonji/coliee_487). The UFC and arXiv search figures come from those projects' reports, slides and results sheet, which aren't in this repo.

## Linting with anti-slop

`npm run lint` runs [Oxlint](https://oxc.rs) with a vendored copy of [anti-slop](https://github.com/dmmulroy/anti-slop) in `tools/oxlint/anti-slop/`: opinionated rules that reject low-evidence TypeScript patterns (chained `as` casts, `unknown` parameters, `typeof` narrowing, and so on).

- `npm run lint -- --fix` applies the spacing autofix. Everything else should be fixed in the code rather than silenced. A type assertion needs a `// SAFETY:` comment explaining why it holds.
- The plugin is vendored, so the rules are ours to edit. `tools/oxlint/anti-slop/UPSTREAM.md` records the source commit and how to pull in upstream changes.
- Rules are enabled in `oxlint.config.ts`. The optional Effect rule group is vendored but off, since this project doesn't use Effect.
