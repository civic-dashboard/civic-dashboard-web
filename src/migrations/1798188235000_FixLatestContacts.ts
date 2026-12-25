import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`DROP MATERIALIZED VIEW "Contacts"`.execute(db);
  await sql`
    CREATE MATERIALIZED VIEW "Contacts" AS
    SELECT DISTINCT
      ON ("contactSlug") "contactName",
      "contactSlug",
      "photoUrl",
      "email",
      "phone"
    FROM
      "RawContacts"
    ORDER BY
      "contactSlug",
      "term" DESC
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP MATERIALIZED VIEW "Contacts"`.execute(db);
  await sql`
    CREATE MATERIALIZED VIEW "Contacts" AS
    SELECT DISTINCT
      ON ("contactSlug") "contactName",
      "contactSlug",
      "photoUrl",
      "email",
      "phone"
    FROM
      (
        SELECT
          *
        FROM
          "RawContacts"
        ORDER BY
          "term" DESC
      ) AS raw
  `.execute(db);
}
