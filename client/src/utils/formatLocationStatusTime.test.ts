/// <reference types="vitest/globals" />
import { describe, expect, it } from 'vitest';
import { formatLocationStatusTime } from './formatLocationStatusTime';

describe('formatLocationStatusTime', () => {
  it('includes the date, without the year, when opening is more than a day away', () => {
    const now = new Date('2026-12-30T22:00:00.000Z');
    const opening = new Date('2027-01-04T08:00:00.000Z');
    const timezone = 'Europe/Belgrade';
    const formatted = formatLocationStatusTime(opening, now, 'en', timezone);
    const expectedDate = new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      timeZone: timezone,
    }).format(opening);

    expect(formatted).toContain(expectedDate);
    expect(formatted).not.toContain('2027');
  });

  it('shows only the time when opening is within a day', () => {
    const now = new Date('2026-12-30T22:00:00.000Z');
    const opening = new Date('2026-12-31T08:00:00.000Z');
    const timezone = 'Europe/Belgrade';

    expect(formatLocationStatusTime(opening, now, 'en', timezone)).toBe(
      new Intl.DateTimeFormat('en', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: timezone,
      }).format(opening)
    );
  });
});
