import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tr } from '../../../frontend/src/lib/i18n.js';
import { getReportLocale, setReportLocale } from '../../../frontend/src/lib/report-locale.js';
beforeEach(() => {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: { setItem: vi.fn() } }));
  vi.stubGlobal('document', { documentElement: { lang: 'id' } });
});
afterEach(() => { setReportLocale('id-ID'); vi.unstubAllGlobals(); });
describe('application language', () => {
  it('switches interface copy, template copy and the document language', () => {
    setReportLocale('en-US');
    expect(tr('Pengaturan')).toBe('Settings');
    expect(tr('Tiket {0} berhasil dibuat', 'HD-7')).toBe('Ticket HD-7 created');
    expect(tr(' Target SLA ')).toBe(' SLA targets ');
    expect(document.documentElement.lang).toBe('en');
    setReportLocale('id-ID');
    expect(tr('Pengaturan')).toBe('Pengaturan');
    expect(tr('Settings')).toBe('Pengaturan');
  });
  it('keeps the chosen language in memory if local storage is denied', () => {
    vi.mocked(window.localStorage.setItem).mockImplementation(() => { throw new Error('blocked'); });
    setReportLocale('en-US');
    expect(getReportLocale()).toBe('en-US');
    expect(tr('Kirim Tiket')).toBe('Submit ticket');
    expect(tr('')).toBe('');
    const node = { userContent: 'Pengaturan' };
    expect(tr(node)).toBe(node);
  });
});
