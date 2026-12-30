import { parseNumberParam } from '@/api/utils';
import { NextRequest } from 'next/server';
import { getCouncillorItemsPaginated } from '@/logic/councillorItems';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const page = parseNumberParam(searchParams, 'page') ?? 1;

  if (Number.isNaN(page) || page < 1) {
    return Response.json(
      { error: `Invalid page: ${searchParams.get('page')} ` },
      { status: 422 },
    );
  }
  const pageSize = parseNumberParam(searchParams, 'pageSize') ?? 10;
  if (Number.isNaN(pageSize) || pageSize < 1 || pageSize > 100) {
    return Response.json(
      { error: `Invalid page size: ${searchParams.get('pageSize')}` },
      { status: 422 },
    );
  }

  const contactSlug = searchParams.get('contactSlug');
  if (!contactSlug) {
    return Response.json(
      { error: 'Missing required parameter: contactSlug' },
      { status: 422 },
    );
  }
  let result: Awaited<ReturnType<typeof getCouncillorItemsPaginated>>;
  try {
    result = await getCouncillorItemsPaginated(contactSlug, page, pageSize);
  } catch (e) {
    // Log the details for maintainers, but don't send them to the caller:
    // the message can reveal internal configuration.
    console.error('Error fetching councillor items:', e);
    return Response.json(
      { error: 'Failed to fetch councillor items' },
      { status: 500 },
    );
  }
  const [agendaItems, itemCount] = result;
  const res = Response.json(agendaItems);
  res.headers.set('agenda-item-count', itemCount.toString());
  // Public data — safe to cache at the CDN for the same duration as the councillor page
  res.headers.set('Cache-Control', 'public, max-age=0');
  res.headers.set(
    'cdn-cache-control',
    'public, max-age=3600, stale-while-revalidate=59',
  );

  return res;
}
