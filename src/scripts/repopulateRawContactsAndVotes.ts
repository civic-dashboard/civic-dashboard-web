import {
  OpenDataClient,
  PackageResource,
} from '@/backend/open-data/OpenDataClient';
import { DB, InsertRawContact, InsertRawVote } from '@/database/allDbTypes';
import { createDB } from '@/database/kyselyDb';
import { reencode } from '@/database/pipelines/csvUtils';

import { formatContactCsvStream } from '@/database/pipelines/rawContactCsvParser';
import { formatVoteCsvStream } from '@/database/pipelines/rawVoteCsvParser';
import { extractTermFromText } from '@/database/pipelines/textParseUtils';
import { Kysely, Transaction, sql } from 'kysely';

export class RepopulateRawContactsAndVotes {
  private static BATCH_SIZE = 2_500;
  // The 2018-2022 CSV is missing most Date/Time values, and prod has no TMMIS
  // agenda item data before this term, so votes start from this term.
  private static EARLIEST_VOTE_TERM = '2022-2026';
  private constructor(
    private readonly trx: Transaction<DB>,
    private readonly openDataClient: OpenDataClient,
  ) {}

  public static async run(db: Kysely<DB>) {
    try {
      await db.transaction().execute(async (trx) => {
        await new RepopulateRawContactsAndVotes(
          trx,
          new OpenDataClient(),
        ).run();
      });
    } catch (error) {
      console.error(`Error during RepopulateRawContactsAndVotes`, error);
      throw error;
    }
  }

  private async run() {
    await this.repopulateRawContacts();
    await this.repopulateRawVotes();
    await this.refreshMatViews();
  }

  private async refreshMatViews() {
    await sql`
      REFRESH MATERIALIZED VIEW "Contacts";

      REFRESH MATERIALIZED VIEW "Councillors";

      REFRESH MATERIALIZED VIEW "Mayors";

      REFRESH MATERIALIZED VIEW "Wards";

      REFRESH MATERIALIZED VIEW "Committees";

      REFRESH MATERIALIZED VIEW "AgendaItems";

      REFRESH MATERIALIZED VIEW "ProblemAgendaItems";

      REFRESH MATERIALIZED VIEW "Motions";

      REFRESH MATERIALIZED VIEW "Votes";

      REFRESH MATERIALIZED VIEW "CouncilMembers";
    `.execute(this.trx);
  }

  private async repopulateRawContacts() {
    const contactsPackage = await this.openDataClient.showPackage('contacts');
    const contactsResources = contactsPackage.result.resources.filter(
      isCompleteCsvResource,
    );
    if (contactsResources.length === 0) {
      throw new Error('No suitable contacts resources found', {
        cause: contactsPackage.result.resources,
      });
    }
    const previousTerms = await this.trx
      .selectFrom('RawContacts')
      .select('term')
      .distinct()
      .execute();
    const termsWithContacts = new Set(previousTerms.map(({ term }) => term));
    await this.deleteAllRawContacts();
    // TODO: Adjust this based on constraints or add logic to determine batch size dynamically
    const batchSize = 4;
    await processInBatches(contactsResources, batchSize, async (resource) => {
      console.log(`Processing resource ${resource.name}`);
      const term = extractTermFromText(resource.name);
      const requestStream = await this.openDataClient.fetchDataset(
        resource.url,
        'utf8',
      );
      const hasContacts = await this.bulkInsertRawContacts(
        formatContactCsvStream(
          term,
          requestStream.map((chunk) => reencode(chunk, 'latin1')),
        ),
      );
      if (!hasContacts && termsWithContacts.has(term)) {
        throw new Error(`No usable contacts in CSV for term ${term}`);
      }
    });
  }

  private async repopulateRawVotes() {
    const votesPackage = await this.openDataClient.showPackage('votes');
    // Keep past terms too, so returning councillors keep their voting history
    // and last term's agenda items keep their votes after an election.
    const voteResources = votesPackage.result.resources
      .filter(isCompleteCsvResource)
      .map((resource) => ({
        url: resource.url,
        term: extractTermFromText(resource.name),
      }))
      .filter(
        ({ term }) => term >= RepopulateRawContactsAndVotes.EARLIEST_VOTE_TERM,
      )
      .sort((a, b) => b.term.localeCompare(a.term))
      // Load one file per term, so a duplicate upload can't double the votes.
      .filter((resource, index, resources) => {
        const isFirstForTerm =
          resources.findIndex(({ term }) => term === resource.term) === index;
        if (!isFirstForTerm) {
          console.warn(
            `Skipping duplicate votes resource for term ${resource.term}: ${resource.url}`,
          );
        }
        return isFirstForTerm;
      });
    if (voteResources.length === 0) {
      throw new Error(`No suitable voting resources found`, {
        cause: votesPackage.result.resources,
      });
    }
    const availableTerms = voteResources.map(({ term }) => term);
    const previousTerms = await this.trx
      .selectFrom('RawVotes')
      .select('term')
      .distinct()
      .execute();
    const termsWithVotes = new Set(previousTerms.map(({ term }) => term));
    for (const term of termsWithVotes) {
      if (availableTerms.includes(term)) continue;
      console.error(`Missing voting resource for term ${term}`);
    }
    await this.trx
      .deleteFrom('RawVotes')
      .where('term', 'in', availableTerms)
      .execute();
    for (const resource of voteResources) {
      console.log(`Processing votes for term ${resource.term}`);
      const requestStream = await this.openDataClient.fetchDataset(
        resource.url,
      );
      const insertedVotes = await this.bulkInsertRawVotes(
        formatVoteCsvStream(resource.term, requestStream),
      );
      if (!insertedVotes && termsWithVotes.has(resource.term)) {
        throw new Error(`No votes found in CSV for term ${resource.term}`);
      }
    }
  }

  private async bulkInsertRawContacts(
    rowStream: AsyncIterable<InsertRawContact>,
  ) {
    let hasContacts = false;
    for await (const batch of asBatches(
      rowStream,
      RepopulateRawContactsAndVotes.BATCH_SIZE,
    )) {
      await this.trx.insertInto('RawContacts').values(batch).execute();
      hasContacts = true;
    }
    return hasContacts;
  }

  private async bulkInsertRawVotes(rowStream: AsyncIterable<InsertRawVote>) {
    let insertedVotes = false;
    for await (const batch of asBatches(
      rowStream,
      RepopulateRawContactsAndVotes.BATCH_SIZE,
    )) {
      await this.trx.insertInto('RawVotes').values(batch).execute();
      insertedVotes = true;
    }
    return insertedVotes;
  }

  private async deleteAllRawContacts() {
    await sql`TRUNCATE "RawContacts";`.execute(this.trx);
  }
}

const isCompleteCsvResource = (resource: PackageResource) =>
  !resource.is_preview &&
  resource.format.toLocaleLowerCase() === 'csv' &&
  resource.url.endsWith('.csv');

async function* asBatches<T>(
  input: AsyncIterable<T> | Array<T>,
  batchSize: number,
): AsyncIterable<Array<T>> {
  let batch = new Array<T>();
  for await (const item of input) {
    batch.push(item);
    if (batch.length === batchSize) {
      yield batch;
      batch = new Array<T>();
    }
  }
  if (batch.length > 0) yield batch;
}

async function processInBatches<T>(
  items: AsyncIterable<T> | Array<T>,
  batchSize: number,
  processFunction: (item: T) => Promise<void>,
) {
  for await (const batch of asBatches(items, batchSize)) {
    await Promise.all(batch.map((item) => processFunction(item)));
  }
}

if (import.meta.main) {
  await RepopulateRawContactsAndVotes.run(createDB());
  process.exit(0);
}
