import { createDB } from '@/database/kyselyDb';
import { resetDatabase } from '@/database/testDb';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach } from 'vitest';

// Every test starts by clearing the database, so refuse to run against
// any database not made for tests, such as your local dev data.
const databaseUrl = process.env.DATABASE_URL ?? '';
if (
  !URL.canParse(databaseUrl) ||
  !new URL(databaseUrl).pathname.endsWith('_test')
) {
  throw new Error(
    'Database tests clear every table, so DATABASE_URL must name a database ending in "_test". See "Running tests" in the README.',
  );
}

// A ?database= parameter in DATABASE_URL overrides its path, so also check
// the database we are actually connected to before clearing anything.
beforeAll(async () => {
  const { rows } = await sql<{
    name: string;
  }>`SELECT current_database() AS name`.execute(createDB());
  if (!rows[0]?.name.endsWith('_test')) {
    throw new Error(
      `Database tests clear every table, but DATABASE_URL connects to "${rows[0]?.name}", which does not end in "_test".`,
    );
  }
});

// Route handlers and getCouncillorItemsPaginated use the shared createDB(),
// so the tests use it too.
beforeEach(async () => {
  await resetDatabase(createDB());
});

afterAll(async () => {
  await createDB().destroy();
});
