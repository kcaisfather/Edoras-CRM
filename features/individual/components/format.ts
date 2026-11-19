/** Bireysel ekranlarının tarih gösterimi (gün.ay.yıl, İstanbul). */
const DAY_FORMAT = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric" });

/** YYYY-MM-DD (İstanbul günü) → 19.11.2026. */
export function formatIsoDay(day: string): string {
  const [y, m, d] = day.split("-");
  return y && m && d ? `${d}.${m}.${y}` : day;
}

/** Zaman damgası → İstanbul günü (19.11.2026). */
export function formatTimestampDay(at: string): string {
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? DAY_FORMAT.format(ms) : "—";
}
