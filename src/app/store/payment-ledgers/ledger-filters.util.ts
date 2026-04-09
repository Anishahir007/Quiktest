/** Inclusive calendar-day filter (browser local date). Empty from/to = no bound. */
export function dateRangeActive(fromYmd: string, toYmd: string): boolean {
  return !!(String(fromYmd || '').trim() || String(toYmd || '').trim());
}

function dayKey(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function parseYmdKey(ymd: string): number | null {
  const s = String(ymd || '').trim();
  if (!s) return null;
  const p = s.split('-').map((x) => Number(x));
  if (p.length !== 3 || p.some((n) => !Number.isFinite(n))) return null;
  return p[0] * 10000 + p[1] * 100 + p[2];
}

/**
 * @param d Order/invoice date
 * @param fromYmd yyyy-MM-dd inclusive (from &lt;input type="date"&gt;)
 * @param toYmd yyyy-MM-dd inclusive
 */
export function isDateInYmdRange(d: Date | null, fromYmd: string, toYmd: string): boolean {
  if (!dateRangeActive(fromYmd, toYmd)) return true;
  if (!d) return false;
  const k = dayKey(d);
  const fk = parseYmdKey(fromYmd);
  const tk = parseYmdKey(toYmd);
  if (fk != null && k < fk) return false;
  if (tk != null && k > tk) return false;
  return true;
}
