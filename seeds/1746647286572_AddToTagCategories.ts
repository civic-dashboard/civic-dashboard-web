import type { Kysely } from 'kysely';
import fs from 'fs';
import { DB } from '@/database/allDbTypes';

export async function seed(db: Kysely<DB>): Promise<void> {
  // Seeds rerun with every production migration. Once the table holds classified
  // terms, reloading this file would replace them with the legacy categories.
  const existing = await db
    .selectFrom('TagCategories')
    .select('tagSlug')
    .limit(1)
    .executeTakeFirst();
  if (existing) {
    console.log('TagCategories already has rows, skipping seed');
    return;
  }

  const rawData = fs.readFileSync('seeds/categories_tags.json', 'utf-8');
  const jsonData = JSON.parse(rawData);

  await db.insertInto('TagCategories').values(jsonData).execute();
  console.log('Seeded TagCategories table successfully');
}
