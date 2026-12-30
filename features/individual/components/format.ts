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

const DAY_TIME_FORMAT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** Zaman damgası → İstanbul günü + saati (19.11.2026 14:05). */
export function formatTimestampDayTime(at: string): string {
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? DAY_TIME_FORMAT.format(ms) : "—";
}

const WHOLE_LIRA_FORMAT = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  currencyDisplay: "narrowSymbol",
  maximumFractionDigits: 0,
});

const LIRA_FORMAT = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Bütçe ve tahmini maliyet: kuruşsuz, tam lira (₺80). */
export function formatWholeLira(kurus: number): string {
  return WHOLE_LIRA_FORMAT.format(Math.round(kurus / 100));
}

const PERCENT_FORMAT = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 0 });

/** 0–1 → "%40". */
export const formatPercent = (ratio: number): string => PERCENT_FORMAT.format(ratio);

/** Kuruş → "₺350,00". */
export function formatKurus(kurus: number | null | undefined): string {
  return kurus == null || !Number.isFinite(kurus) ? "—" : LIRA_FORMAT.format(kurus / 100);
}
