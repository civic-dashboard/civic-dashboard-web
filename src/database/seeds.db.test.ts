// kysely runs every file in seeds/ as a seed, so this test can't live there, and @/ only covers src/.
// eslint-disable-next-line no-restricted-imports -- seeds/ has no import alias
import { seed as seedAgendaItemCategories } from '@/../seeds/1750790001580_AgendaItemCategories';
// eslint-disable-next-line no-restricted-imports -- seeds/ has no import alias
import { seed as seedTagCategories } from '@/../seeds/1746647286572_AddToTagCategories';
import { DB } from '@/database/allDbTypes';
import { createDB } from '@/database/kyselyDb';
import { ControlledTransaction } from 'kysely';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Other tests rely on the seeded TagCategories rows, so roll back every change.
let trx: ControlledTransaction<DB>;
beforeEach(async () => {
  trx = await createDB().startTransaction().execute();
  await trx.deleteFrom('TagCategories').execute();
});
afterEach(async () => {
  await trx.rollback().execute();
});

const tagCategory = (category: string, tagSlug: string) => ({
  category,
  tagRaw: tagSlug,
  tagNormalized: tagSlug,
  tagSlug,
});

describe('TagCategories seed', () => {
  it('loads the legacy categories into an empty table', async () => {
    await seedTagCategories(trx);

    const rows = await trx.selectFrom('TagCategories').selectAll().execute();
    expect(rows.length).toBeGreaterThan(0);
  });

  it('keeps existing rows', async () => {
    const classified = tagCategory('Biking', 'bike-lanes');
    await trx.insertInto('TagCategories').values(classified).execute();

    await seedTagCategories(trx);

    const rows = await trx.selectFrom('TagCategories').selectAll().execute();
    expect(rows).toEqual([classified]);
  });
});

describe('AgendaItemCategories seed', () => {
  it('skips Uncategorized terms', async () => {
    await trx
      .insertInto('TagCategories')
      .values([
        tagCategory('Biking', 'bike-lanes'),
        tagCategory('Uncategorized', 'miscellaneous'),
      ])
      .execute();
    await trx
      .insertInto('AgendaItemSubjectTerms')
      .values(
        ['bike-lanes', 'miscellaneous'].map((slug) => ({
          agendaItemId: 1,
          subjectTermRaw: slug,
          subjectTermNormalized: slug,
          subjectTermSlug: slug,
        })),
      )
      .execute();

    await seedAgendaItemCategories(trx);

    const rows = await trx
      .selectFrom('AgendaItemCategories')
      .selectAll()
      .execute();
    expect(rows).toEqual([{ agendaItemId: 1, category: 'Biking' }]);
  });
});
