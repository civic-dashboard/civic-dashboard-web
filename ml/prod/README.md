# Production App

This directory contains a Modal app to run the zeroshot classification used to categorize agenda item subject terms.

## Setup

1. Create a modal account: https://modal.com/signup
2. (Optional) Add a credit card to your account to get $30/month free credits.
3. Install `uv` - https://docs.astral.sh/uv/getting-started/installation/
4. Setup venv, install deps: `cd ml/prod && uv sync`

## Running App

The Modal app requires 3 inputs:
- Subject terms - subject terms we want to classify, `.txt` file
- Categories - a JSON object of all possible categories and their descriptions (`inputs/categories.json`)
- Post-processing rules - a JSON object of all the post-processing rules (`inputs/post-processing-rules.json`)
```shell
uv run modal run app.py \
  --terms-file ../samples/subject_terms_sample_500.txt\
  --categories-file inputs/categories.json \
  --post-rules-file inputs/post-processing-rules.json
```

The output will be written to `results.csv`. Its score columns and `max_cat` use category slugs.

## Categories

`inputs/categories.json` is shared by this app, the classification workflow and the site (`src/constants/categories.ts`). Each category has:
- `slug` - identifies the category in the database, URLs and post-processing rules. Slugs must never change, because stored rows, shared links and subscriptions refer to them.
- `name` - the display name. Changing it doesn't affect stored data, but the classifier's prompt includes it, so scores may shift in later runs.
- `description` - tells the classifier what belongs in the category.

The notebook has its own copy in `ml/dev/input/`. Changing that copy doesn't affect production.
