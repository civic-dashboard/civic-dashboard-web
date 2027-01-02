# Dependencies

This file comprehensively lists the dependencies of the project, and why they are used!

## Core dependencies

- `next` is our framework of choice
- `react` and `react-dom` are the core react dependencies
- `typescript` provides static typing for the project. `@types/*` packages provide types for specific dependencies

## Deployment/ops

- `@opennextjs/cloudflare` and `wrangler` are needed to deploy the app to Cloudflare
- we also use GitHub actions for CI, these files can be found in `.github/workflows`. We use `tsx` as our script runner.

## HTML sanitization

- `sanitize-html` is used for all HTML sanitization, both on the server
  (SSR, email templates) and in the browser. It is a pure-JS HTML parser
  that works without a DOM, which means it doesn't pull in `jsdom` (the
  previous approach via `isomorphic-dompurify` added ~14 MB).
  *Import via `@/logic/sanitize` — never import `sanitize-html` directly.*
- `@types/sanitize-html` provides TypeScript types for `sanitize-html`.

## Emails

- `react-email` is used for constructing email content.
- `resend` is our prod email provider.
- `nodemailer` and `maildev` are used for previewing emails in development.

## Analytics

- We use `umami` for analytics.

## UI

- We use `shadcn/ui` as our component framework. It takes a unique approach where it simply inlines the code for the components you use into the library, so there's no direct dependency on it. But it installs several transitive dependencies
  - `tailwind` is the core styling framework, and has a few related packages.
  - `lucide-react` provides icons
  - `@radix-ui/*` and `cmdk` are headless components
  - `postcss`, `clsx`, and `class-variance-authority` are styling utility packages
- `react-intersection-observer` gives us an easy-to-use API for checking if a DOM element is in the viewport

## Database

- All `kysely` and `postgres` related packages are used for the database.
- `hash-sum`, `csv-parse`, and `slugify` are used for various backend data-munging purposes.

## Search

- `mark.js` powers the search term highlighting

## Dev experience

- All `eslint` related dependencies and `prettier` are for ensuring our codebase has consistent best practices and code style. Recommended `eslint-plugin-jsx-a11y` rules are enabled in `eslint.config.mjs` (bundled via `eslint-config-next`).
- `vitest` runs our unit tests (`npm test`). Test files sit next to the code they test, e.g. `toSlug.test.ts` beside `toSlug.ts`
- `playwright` launches headless Chromium for automated browser accessibility checks (`npm run test:a11y`).
- `@axe-core/playwright` runs axe-core WCAG 2.0–2.2 A/AA checks against rendered pages inside Playwright.


## ML

- `uv` is the preferred Python package manager as it provides a simpler interface for managing dependencies, while still exposing familiar `pip` and `python` interfaces
- `Jupyter Notebook` is used as a development environment for ML applications, which can be run locally or on hosted platforms (eg. Kaggle, Modal)
- `Modal` is a hosted environment for running GPU-bound applications. We use it to run inference for our production app, and occasionally for development. 