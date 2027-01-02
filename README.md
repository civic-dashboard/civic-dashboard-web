# Civic Dashboard Web App

This repository hosts the in-progress Civic Dashboard Web App! This page focuses on giving users an easy way to identify upcoming civic engagement opportunities in Toronto, and how they can take action on those opportunities. The currently deployed version can be found at [civicdashboard.ca](https://civicdashboard.ca).

## Quick links

Take a look at the following documentation files to get a better lay of the land, or skip to [Getting started](./README.md#getting-started) if you just want to clone the repo and start exploring!

- [ARCHITECTURE.md](./docs/ARCHITECTURE.md) gives a high-level overview of the tech stack.
- [CODEBASE.md](./docs/CODEBASE.md) lays out the file structure of the repository.
- [CONTRIBUTING.md](./docs/CONTRIBUTING.md) contains guidelines on making changes to the codebase.
- [DEPENDENCIES.md](./docs/DEPENDENCIES.md) explains what dependencies we use and why.
- [DATASOURCES.md](./docs/DATASOURCES.md) details which data sources we query from.
- [WIKI_MEDIA.md](./docs/WIKI_MEDIA.md) explains how to add images and video to wiki pages.

## Getting started

To get started with local development, you'll need to take the following steps:

### Required tools

You will need the following installed on your system:

- nodejs: the version used in the project is listed in [.tool-versions](./.tool-versions), and can be managed using [asdf](https://asdf-vm.com/) version manager. Or follow [the official install guide](https://nodejs.org/en/download).
- Docker Compose: [installation docs](https://docs.docker.com/compose/install/).

### Clone the repo

```sh
git clone https://github.com/civic-dashboard/civic-dashboard-web
cd civic-dashboard-web
npm install
```

### Initialize your environment files

```sh
cat >> .env  << EOF
DATABASE_URL=postgresql://postgres:postgres@localhost:54320/civic_dashboard
HOSTNAME_FOR_EMAIL_LINKS=http://localhost:3000
RESEND_API_KEY=not-needed-for-local-dev
EOF
```

### Initialize the database

```sh
npm run docker:start
npm run db:run-migrations
```

### Load a small amount of data to populate the database

This will download Agenda Item Considerations from the last month up until a month from now and save it into your local PostgreSQL

```sh
npm run tsxe src/scripts/updateDatabase.ts
```

This will download all available Votes and Councillors and save into your local database.

```sh
npm run tsxe src/scripts/repopulateRawContactsAndVotes.ts
```

### Generate the static pages for the wiki

```sh
npm run dev:html
```

See [docs/WIKI_MEDIA.md](./docs/WIKI_MEDIA.md) for adding images, video, and new wiki pages.

### Run the app

```sh
npm run dev
```

Try editing `src/app/page.tsx` to see your changes live! They should be visible on http://localhost:3000

### Running tests

We use [Vitest](https://vitest.dev) for unit tests. Tests live next to the code they test, e.g. `src/logic/toSlug.test.ts` sits beside `src/logic/toSlug.ts`.

```sh
npm test            # run all tests once
npm run test:watch  # re-run tests as you edit
```

`npm run validate` also runs the tests, after the lint and type checks.

Tests also run automatically on every pull request. They don't need the database or any environment files.

Database tests end in `.db.test.ts` and run separately. They clear every table before each test, so they only run against a database whose name ends in `_test`, never your local data. To set one up once and run them:

```sh
docker compose exec database createdb -U postgres civic_dashboard_test
DATABASE_URL=postgresql://postgres:postgres@localhost:54320/civic_dashboard_test npm run db:run-migrations
DATABASE_URL=postgresql://postgres:postgres@localhost:54320/civic_dashboard_test npm run test:db
```

Run the migrations command again after pulling new migrations. On pull requests, the Check migrations job runs these tests.

#### Accessibility checks

`npm run test:a11y` runs [axe-core](https://github.com/dequelabs/axe-core) in headless Chromium against `/`, `/actions`, `/councillors`, `/how-council-works`, `/wiki`, and `/feedback` at `390px` and `1280px` widths (WCAG 2.0–2.2, levels A and AA). It prints the page, width, rule, and element for each violation and exits with a non-zero status if any violations are found.

Install Chromium once before running it for the first time:

```sh
npx playwright install chromium
```

Run it against a local dev server (`http://localhost:3000` by default) or pass a custom base URL for another port or preview deployment:

```sh
npm run test:a11y
npm run test:a11y -- http://localhost:3001
npm run test:a11y -- https://civicdashboard.ca
```

You can also set `A11Y_BASE_URL` instead of passing a CLI argument. `npm run lint` also runs the recommended `eslint-plugin-jsx-a11y` rules on JSX files, including shared wrapper components.

### Emails

We use maildev to preview emails in development. After starting your docker containers, navigate to http://localhost:1080 in your browser. All emails that are sent from the app in development mode will show up in this inbox!

Note that links in emails will by default link to https://civicdashboard.ca, rather than your local dev server. `HOSTNAME_FOR_EMAIL_LINKS` in your environment file is where you can change this.
