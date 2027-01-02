// Ingests ML classification results into the database.
//
// Invoked by a GHA workflow to insert the output from generateCategoryMapping.ts
// into the database.
//
// Usage:
//   npm run tsxe src/scripts/ingestClassificationResults.ts <subject_term_category_mapping.json>
//   npm run tsxe src/scripts/ingestClassificationResults.ts <subject_term_category_mapping.json> -- --all
//
// Pass `--all` when the mapping covers every subject term. It replaces the whole
// TagCategories table, so terms no longer used by any item don't keep categories
// from an older set.

import { readFile } from 'fs/promises';
import { parseArgs } from 'node:util';
import { Kysely } from 'kysely';
import { DB } from '@/database/allDbTypes';
import { createDB } from '@/database/kyselyDb';
import {
  acquireCategoryWriteLock,
  inTransaction,
  processAgendaItemSubjectTerms,
} from '@/database/queries/agendaItems';

type CategoryMappingEntry = {
  tagRaw: string;
  category: string;
  tagNormalized: string;
  tagSlug: string;
};

async function parseCategoryMappingJson(
  jsonPath: string,
): Promise<CategoryMappingEntry[]> {
  const data = JSON.parse(
    await readFile(jsonPath, 'utf8'),
  ) as CategoryMappingEntry[];
  console.log(
    `Loaded ${data.length} category mapping entries from ${jsonPath}`,
  );
  return data;
}

/**
 * Replaces TagCategories entries with the new set, either for the given slugs
 * or, with `replaceAll`, for the whole table.
 */
async function upsertTagCategories(
  db: Kysely<DB>,
  entries: CategoryMappingEntry[],
  replaceAll: boolean,
): Promise<void> {
  const slugs = entries.map((e) => e.tagSlug);

  await inTransaction(db, async (trx) => {
    await trx
      .deleteFrom('TagCategories')
      .$if(!replaceAll, (query) => query.where('tagSlug', 'in', slugs))
      .execute();
    await trx.insertInto('TagCategories').values(entries).execute();
  });

  console.log(`Replaced ${entries.length} TagCategories rows`);
}

/**
 * Core ingestion logic. Upserts category mapping entries into TagCategories,
 * then fully re-derives the subject-term and category tables.
 *
 * While this is not a very efficient implementation, it is the simplest way to
 * ensure that changes to the set of categories won't result in stale entries.
 */
export async function ingestClassificationResults(
  db: Kysely<DB>,
  mappingEntries: CategoryMappingEntry[],
  { replaceAll }: { replaceAll: boolean },
): Promise<void> {
  if (mappingEntries.length === 0) {
    console.log('No entries to insert.');
    return;
  }

  console.log(
    `Prepared ${mappingEntries.length} term→category mappings for insertion`,
  );

  await inTransaction(db, async (trx) => {
    await acquireCategoryWriteLock(trx);
    await upsertTagCategories(trx, mappingEntries, replaceAll);

    console.log('');
    console.log('── Rebuilding derived tables ──');
    await processAgendaItemSubjectTerms(trx);
  });

  console.log('');
  console.log('── Ingestion Summary ──');
  console.log(`  Subject terms updated:   ${mappingEntries.length}`);
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { all: { type: 'boolean', default: false } },
    allowPositionals: true,
  });
  const [mappingPath] = positionals;

  if (!mappingPath) {
    console.error(
      'Usage: npm run tsxe src/scripts/ingestClassificationResults.ts <subject_term_category_mapping.json> [-- --all]',
    );
    process.exit(1);
  }

  const mappingEntries = await parseCategoryMappingJson(mappingPath);

  const db = createDB();
  try {
    await ingestClassificationResults(db, mappingEntries, {
      replaceAll: values.all,
    });
  } finally {
    await db
      .destroy()
      .catch((err) => console.error('Failed to destroy DB connection:', err));
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error('Error during ingestion:', err);
    process.exit(1);
  });
}
