import { createDB } from '@/database/kyselyDb';
import { agendaItem, insertAgendaItemRows } from '@/database/testDb';
import { ingestClassificationResults } from '@/scripts/ingestClassificationResults';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const db = createDB();

const entry = (category: string, tagSlug: string) => ({
  category,
  tagRaw: tagSlug,
  tagNormalized: tagSlug,
  tagSlug,
});
const byTerm = (rows: { category: string; tagSlug: string }[]) =>
  Object.fromEntries(rows.map(({ tagSlug, category }) => [tagSlug, category]));

const tagCategories = async () =>
  byTerm(await db.selectFrom('TagCategories').selectAll().execute());
const itemCategories = () =>
  db
    .selectFrom('AgendaItemCategories')
    .select(['agendaItemId', 'category'])
    .orderBy('agendaItemId')
    .execute();

describe('ingestClassificationResults', () => {
  // resetDatabase leaves TagCategories alone, and other tests need its seeded rows.
  let seeded: ReturnType<typeof entry>[];
  beforeAll(async () => {
    seeded = await db.selectFrom('TagCategories').selectAll().execute();
  });
  afterAll(async () => {
    await db.deleteFrom('TagCategories').execute();
    await db.insertInto('TagCategories').values(seeded).execute();
  });

  beforeEach(async () => {
    await db.deleteFrom('TagCategories').execute();
    await db
      .insertInto('TagCategories')
      .values([entry('bikes', 'cycling'), entry('dogs', 'kennels')])
      .execute();
    await insertAgendaItemRows(db, [
      agendaItem({ agendaItemId: 1, subjectTerms: 'cycling' }),
    ]);
  });

  it('replaces only the given terms by default', async () => {
    await ingestClassificationResults(db, [entry('Biking', 'cycling')], {
      replaceAll: false,
    });

    expect(await tagCategories()).toEqual({
      cycling: 'Biking',
      kennels: 'dogs',
    });
    expect(await itemCategories()).toEqual([
      { agendaItemId: 1, category: 'Biking' },
    ]);
  });

  it('removes terms missing from the mapping when replacing everything', async () => {
    await ingestClassificationResults(db, [entry('Biking', 'cycling')], {
      replaceAll: true,
    });

    expect(await tagCategories()).toEqual({ cycling: 'Biking' });
  });

  it('keeps the current rows when the mapping is empty', async () => {
    await ingestClassificationResults(db, [], { replaceAll: true });

    expect(await tagCategories()).toEqual({
      cycling: 'bikes',
      kennels: 'dogs',
    });
  });

  it('keeps the current rows when the insert fails', async () => {
    const duplicate = entry('Biking', 'cycling');

    await expect(
      ingestClassificationResults(db, [duplicate, duplicate], {
        replaceAll: true,
      }),
    ).rejects.toThrow();

    expect(await tagCategories()).toEqual({
      cycling: 'bikes',
      kennels: 'dogs',
    });
  });

  it('rolls back TagCategories and derived tables when the rebuild fails', async () => {
    await ingestClassificationResults(db, [entry('bikes', 'cycling')], {
      replaceAll: false,
    });
    expect(await itemCategories()).toEqual([
      { agendaItemId: 1, category: 'bikes' },
    ]);

    await sql
      .raw(
        `
        CREATE OR REPLACE FUNCTION fail_rebuild_on_ingest() RETURNS TRIGGER AS $$
        BEGIN
          RAISE EXCEPTION 'forced ingest rebuild failure';
        END;
        $$ LANGUAGE plpgsql;

        CREATE TRIGGER trg_fail_rebuild_on_ingest
          BEFORE INSERT ON "AgendaItemSubjectTerms"
          FOR EACH ROW EXECUTE FUNCTION fail_rebuild_on_ingest();
      `,
      )
      .execute(db);

    try {
      await expect(
        ingestClassificationResults(db, [entry('Biking', 'cycling')], {
          replaceAll: true,
        }),
      ).rejects.toThrow('forced ingest rebuild failure');
    } finally {
      await sql`
        DROP TRIGGER IF EXISTS trg_fail_rebuild_on_ingest ON "AgendaItemSubjectTerms";

        DROP FUNCTION IF EXISTS fail_rebuild_on_ingest ();
      `.execute(db);
    }

    expect(await tagCategories()).toEqual({
      cycling: 'bikes',
      kennels: 'dogs',
    });
    expect(await itemCategories()).toEqual([
      { agendaItemId: 1, category: 'bikes' },
    ]);
    expect(
      await db
        .selectFrom('AgendaItemSubjectTerms')
        .select(['agendaItemId', 'subjectTermSlug'])
        .execute(),
    ).toEqual([{ agendaItemId: 1, subjectTermSlug: 'cycling' }]);
  });
});
