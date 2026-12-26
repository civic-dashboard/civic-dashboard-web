import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { EventData } from '@/api/publicConsultation';
import { PublicConsultationCard } from '@/components/PublicConsultationCard';

it('shows event details without a Location section when locations is empty', () => {
  const calEvent: Partial<EventData['calEvent']> = {
    eventName: 'Transit consultation',
    description: 'Share your feedback on bus routes.',
    startDateTime: '2099-01-01T14:00:00Z',
    endDateTime: '2099-01-01T15:00:00Z',
    locations: [],
  };
  const event = { calEvent } as EventData;

  const html = renderToStaticMarkup(<PublicConsultationCard event={event} />);

  expect(html).toContain('Transit consultation');
  expect(html).toContain('Share your feedback on bus routes.');
  expect(html).not.toContain('Location');
});
