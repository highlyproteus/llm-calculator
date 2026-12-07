# LLM Calculator

Compare up to six language models benchmark by benchmark, see where each one wins, and check how each one runs on your
machine or fits your budget.

- **One table.** The model cards are the column headers: the main model first, up to five others. Click a card to
  change it to another model; "Make main" and "Remove" sit underneath. Rows show the overall score, benchmarks won and
  each area's score; open an area to see every benchmark behind it, with the best comparable result highlighted.
  Price, how it runs on your setup and memory close the table.
- **Add model / Change** opens one search box over the 1,250 benchmarked models, models on sale that nobody has
  benchmarked yet (from OpenRouter's live list), and every model on the Hugging Face Hub, by name or by publisher
  (unsloth, bartowski, lmstudio-community…). A Hub repo that was made from a benchmarked model (a GGUF, an MLX
  conversion, a fine-tune) uses that model's benchmarks, and adds whatever the repo publishes in its own eval results.
- **Settings** holds your machine and budget, which benchmarks to list, and how to read the table. **Theme** changes the
  colours; the choice stays in your browser.
- **Share it.** The whole state lives in the URL; the first model listed is the main one, `hf:<org>/<repo>` a Hub repo,
  `or:<author>/<model>` a model listed on OpenRouter.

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

### Models too new to have benchmarks

whatmodel adds a model once someone reviews its results, which can take weeks. So the site also reads OpenRouter's
public model list (`openrouter.ai/api/v1/models`), and the model list offers any model there that whatmodel doesn't
have. Such a column shows only what OpenRouter states (price, context window, open or closed weights, the date it was
listed) and no scores. Once whatmodel has the model, the same link shows its benchmarks. `src/openrouter.ts` has the
matching, and `src/openrouter.test.ts` pins it.

### Results from the Hugging Face Hub

The site also asks the Hub (`huggingface.co/api/models`) for each compared repo's `.eval_results` and lists them
under "Published on Hugging Face", exactly as published and linked to their source. They're never ranked: the source
is a label the submitter typed, and the unit and direction aren't stated, so these rows get no highlight, no difference
from the main model, and don't count toward "Benchmarks won". A repo's base model
comes from its card's `base_model` and the Hub's `base_model:` tags; `scripts/build-data.ts` maps every model's own
repo and every download whatmodel lists back to the model. `src/hf.ts` has the mapping, and `src/hf.test.ts` pins it.

## Privacy

No cookies, accounts, analytics or tracking. The only thing stored is the colour theme, in the visitor's own browser.
The browser never contacts Hugging Face or OpenRouter itself: `api/hub.ts` and `api/openrouter.ts` are small Vercel
functions that make those requests (only the few the app needs, with checked inputs) and let Vercel's CDN cache the
answers. `vercel.json` sets a Content Security Policy that only allows this site's own origin, plus the usual hardening
headers. The privacy notice is `public/privacy.html`, served at `/privacy`. In development, `vite.config.ts` serves
`api/*.ts` the same way.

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

`npm run build` produces `dist/`, and `api/` holds two Vercel functions. On Vercel the settings are in `vercel.json`; the
submodule is public, so Vercel checks it out. `.github/workflows/refresh-data.yml` commits the updated submodule pin
daily, which redeploys.

## Licences

Code: MIT (`LICENSE`). Data: CC BY-SA 4.0 from whatmodel, and each result under its own source's licence; the CC BY-SA
terms cover redistributing that data, not the app's own code. Logos are their owners' trademarks. See `DATA-LICENSE.md`.
