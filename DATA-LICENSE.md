# Data licence

The code in this repository is MIT-licensed (see `LICENSE`). The data the site serves is not part of this repository:
`npm run data` generates it into `public/data/` from the [whatmodel](https://github.com/jakemanger/whatmodel)
dataset, pinned as the `vendor/whatmodel` submodule.

- whatmodel's contributions to that dataset (selection, identifier mapping, transcription, unit conversion and
  derived scores) are © Merlinsbeard Pty Ltd under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
  See `vendor/whatmodel/DATA-LICENSE.md`.
- The files in `public/data/` adapt that dataset (fields trimmed, results regrouped per model, scores rounded), so they
  are distributed under the same licence, CC BY-SA 4.0, with credit to whatmodel.sh.
- Every benchmark result keeps its own source's licence and attribution. Each result carries its source URL, and the
  site links every number to it. whatmodel's ledger of sources and their licences is `vendor/whatmodel/data/sources.json`,
  with full notices in `vendor/whatmodel/licenses/`.
- Model, product and company names are trademarks of their owners and are used only to identify them.
- Maker logos (copied from whatmodel's `icons/providers/` into `/data/icons/`) and the Hugging Face avatars the site
  shows for publishers are trademarks or images of their owners. They're shown only to identify a model's maker or
  publisher, and are not covered by the MIT or CC BY-SA licences.
- The list of models too new to be benchmarked comes live from OpenRouter's public model API, and Hugging Face search
  results and eval results come live from the Hugging Face Hub API. Neither is redistributed in this repository.

The site also bundles parts of whatmodel's MIT-licensed code (`lib/fit.ts`, `lib/format.ts` and the modules they import);
its licence is in `vendor/whatmodel/LICENSE`, and the build copies it to `/data/LICENSE-whatmodel.txt`.
