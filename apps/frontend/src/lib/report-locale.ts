export type ReportLocale = 'id-ID' | 'en-US';
const key = 'lapor-report-locale';
let locale: ReportLocale = 'id-ID';
try { if (typeof window !== 'undefined' && window.localStorage.getItem(key) === 'en-US') locale = 'en-US'; } catch { /* Memory fallback. */ }
export function getReportLocale(): ReportLocale { return locale; }
export function setReportLocale(value: ReportLocale) {
  locale = value;
  try { window.localStorage.setItem(key, value); } catch { /* Keep this tab usable without browser storage. */ }
  document.documentElement.lang = value === 'en-US' ? 'en' : 'id';
  window.dispatchEvent(new Event('lapor-report-locale-changed'));
}
if (typeof window !== 'undefined') {
  document.documentElement.lang = locale === 'en-US' ? 'en' : 'id';
  window.addEventListener('storage', (event) => {
    if (event.key === key) {
      locale = event.newValue === 'en-US' ? 'en-US' : 'id-ID';
      document.documentElement.lang = locale === 'en-US' ? 'en' : 'id';
      window.dispatchEvent(new Event('lapor-report-locale-changed'));
    }
  });
}
