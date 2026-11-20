# LLM Calculator

Compare up to six language models benchmark by benchmark, see where each one wins, and find models that come
close to a main model while running on your machine or fitting your budget.

One page, top to bottom:

- **Your setup.** Pick a machine (a Mac's unified memory, or a PC's RAM and graphics card memory) and a budget.
- **Close to your main model.** Models scoring within ±N points of the main model's overall or per-area score that run
  on that setup, ordered by score, price or download size. One click adds one to the comparison.
- **Comparison.** The model cards are the column headers: the main model first, up to five others, and an "Add model"
  slot that opens a searchable list of every model (filters: close to the main model, runs on your setup, open
  weights). Rows show the overall score, benchmarks won, and each area's score; open an area to see every benchmark
  behind it, with the best comparable result highlighted. Price, how it runs on your setup and memory close the table.
- **Share it.** The whole state lives in the URL; the first model listed is the main one.

## Where the numbers come from

All data comes from [whatmodel](https://github.com/jakemanger/whatmodel), the open dataset behind
[whatmodel.sh](https://whatmodel.sh): about 19,000 language-model benchmark results across 600+ benchmarks and 1,250
models, each with a source link and a licence check, plus API prices and download sizes. It is pinned as the
`vendor/whatmodel` git submodule, and a daily workflow moves the pin to whatmodel's latest commit.

What this app reuses from whatmodel rather than reimplementing:

- **Overall and per-area scores**: whatmodel's item-response-theory fit (`lib/score.ts`), which puts every benchmark on
  one scale (50 = average model, 15 = one standard deviation). See [how it works](https://whatmodel.sh/method).
- **Whether a model runs on a machine or budget**: whatmodel's `rank()` (`lib/fit.ts`): memory a download needs with an
  8k-token conversation, what macOS lets the GPU use, offloading to system RAM, blended 3:1 API prices.

### How benchmark rows are compared

The same benchmark run by different evaluators gives different numbers (harness, settings, judge, and makers' own
numbers tend to run hot). So for each benchmark, the evaluator that ran it on the most selected models is the row's
reference. Only results from that evaluator compete for the highlight. A model whose result comes from someone else is
shown in italics and not ranked. Rows where no two models share an evaluator are marked "mixed sources" and have no winner. Results
reported by the model's own maker carry a °. Differences from the main model are shown only when both come from the
same evaluator. `src/compare.ts` has the rules, and `src/compare.test.ts` pins them.

Missing a model or a result? Add it to whatmodel ([CONTRIBUTING](https://github.com/jakemanger/whatmodel/blob/main/CONTRIBUTING.md)).
Every number there is reviewed against an openly licensed source, and it reaches this site on the next refresh.

## Development

Requires Node 22.18 or newer (TypeScript runs natively).

```sh
git clone --recurse-submodules <this repo>
npm install
npm run dev        # builds public/data from vendor/whatmodel, then starts Vite
npm test           # comparison rules
npm run typecheck
npm run build      # data + production bundle in dist/
```

`scripts/build-data.ts` writes `public/data/index.json` (every model with its scores, price and downloads, every
benchmark, the areas and evaluators) and `public/data/results/<model>.json` (one model's results, fetched when it's
compared). `public/data` is generated, not committed.

## Deploying

Static site: `npm run build` produces `dist/`. On Vercel the settings are in `vercel.json`; the submodule is public, so
Vercel checks it out. `.github/workflows/refresh-data.yml` commits the updated submodule pin daily, which redeploys.

## Licences

Code: MIT (`LICENSE`). Data: CC BY-SA 4.0 from whatmodel, and each result under its own source's licence. See
`DATA-LICENSE.md`.
