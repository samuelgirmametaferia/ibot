const DEFAULT_LOCALE = 'en-US';

const DEFAULT_DATETIME_OPTIONS: Intl.DateTimeFormatOptions = {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
};

const DEFAULT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  dateStyle: 'medium',
  timeZone: 'UTC',
};

function safeDate(input: string | number | Date): Date | null {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date;
}

export function formatDateTime(
  input: string | number | Date,
  options: Intl.DateTimeFormatOptions = DEFAULT_DATETIME_OPTIONS,
  locale: string = DEFAULT_LOCALE,
): string {
  const date = safeDate(input);
  if (!date) return '';
  return new Intl.DateTimeFormat(locale, { ...DEFAULT_DATETIME_OPTIONS, ...options }).format(date);
}

export function formatDate(
  input: string | number | Date,
  options: Intl.DateTimeFormatOptions = DEFAULT_DATE_OPTIONS,
  locale: string = DEFAULT_LOCALE,
): string {
  const date = safeDate(input);
  if (!date) return '';
  return new Intl.DateTimeFormat(locale, { ...DEFAULT_DATE_OPTIONS, ...options }).format(date);
}
