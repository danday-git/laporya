import { describe, expect, it } from 'vitest';
import { ticketReference } from '../../dist/src/common/ticket-reference.js';

describe('pasted ticket references', () => {
  const id = '71a9af54-40d0-4c91-8e4d-e08b051d9dc7';
  it('accepts human numbers, IDs and both supported link shapes', () => {
    expect(ticketReference(' hd-1042 ')).toEqual({ ticketNumber: 'HD-1042' });
    for (const value of [
      id,
      `/tickets/${id}`,
      `https://helpdesk.example/tickets/${id}`,
      `https://helpdesk.example/my-tickets?status=OPEN&preview=${id}`,
    ])
      expect(ticketReference(value)).toEqual({ id });
  });
  it('rejects malformed and unrelated URLs without fetching them', () => {
    for (const value of [
      'hello',
      'HD-',
      'https://example.org/other',
      'javascript:alert(1)',
      '/tickets/new',
      'http://[broken',
    ])
      expect(ticketReference(value)).toBeNull();
  });
});
