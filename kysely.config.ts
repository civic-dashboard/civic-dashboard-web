import { defineConfig } from 'kysely-ctl';
import { PostgresJSDialect } from 'kysely-postgres-js';
import { Kysely } from 'kysely';

import { createPostgres } from '@/database/psql';

export default defineConfig({
  kysely: new Kysely({
    dialect: new PostgresJSDialect({
      postgres: createPostgres(),
    }),
    log: ['error'],
  }),
  migrations: {
    migrationFolder: 'src/migrations',
    // Allow migrations with earlier timestamps to apply after newer ones merge
    allowUnorderedMigrations: true,
  },
});
