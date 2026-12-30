export function formatLocationStatusTime(
  date: Date | null,
  now: Date,
  language: string,
  timezone: string
): string {
  if (!date) return '';

  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone || 'Europe/Belgrade',
  };
  if (date.getTime() - now.getTime() > 24 * 60 * 60 * 1000) {
    return new Intl.DateTimeFormat(language, {
      ...options,
      day: 'numeric',
      month: 'short',
    }).format(date);
  }
  return new Intl.DateTimeFormat(language, options).format(date);
}
