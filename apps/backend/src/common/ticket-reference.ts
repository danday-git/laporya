const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Extract identifiers only; pasted URLs are never fetched. */
export function ticketReference(input: string): { id: string } | { ticketNumber: string } | null {
  let value = input.trim();
  if (/^(https?:\/\/|\/|\?)/i.test(value)) {
    try {
      const url = new URL(value, 'http://local.invalid');
      value =
        url.searchParams.get('preview') ?? url.pathname.match(/^\/tickets\/([^/]+)\/?$/)?.[1] ?? '';
      value = decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  if (uuid.test(value)) return { id: value.toLowerCase() };
  if (/^HD-\d+$/i.test(value)) return { ticketNumber: value.toUpperCase() };
  return null;
}
