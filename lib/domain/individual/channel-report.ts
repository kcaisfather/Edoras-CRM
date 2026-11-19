/**
 * Kanal raporu — "kayıtları kim getirdi" (Bireysel / B2C görev 93, 19.11 grill). Saf toplama; veri
 * lib/server/edoras.ts'ten (Edoras `student_referrals` 412/418 + `student_signup_sources` 418, SALT OKUMA).
 *
 *  1) Getiren dağılımı: `student_referrals.created_at` aralıkta; kaynak türü (kurum kodu / kampanya kodu / öğretmen
 *     daveti) × getiren (kurum adı / kampanya adı + sahibi / öğretmen adı) × kayıt sayısı, çoktan aza.
 *  2) "Nereden duydun?" dağılımı: `student_signup_sources.created_at` aralıkta (KA8 yalnız istatistik).
 *
 * Kodsuz ve soruyu atlayan kayıtlar raporda yoktur (satırları yok). Öğrenci adı / telefonu HİÇ okunmaz; yalnız sayılar
 * (gelir payı da hesaplanmaz — KA4).
 */
import { addDays, daysBetween, isIsoDate, todayIso } from "@/lib/domain/institutions/rules";
import {
  HEARD_FROM_VALUES,
  REFERRAL_SOURCES,
  isCampaignOwnerType,
  isHeardFrom,
  isReferralSource,
  type CampaignOwnerType,
  type HeardFrom,
  type ReferralSource,
} from "./campaign-codes";

/** Varsayılan aralık: bugün dahil son 30 gün (Satış Performansı ve dönem seçicinin "Aylık"ıyla aynı). */
export const CHANNEL_REPORT_DEFAULT_DAYS = 30;
/** En uzun aralık (gün). */
export const CHANNEL_REPORT_MAX_DAYS = 400;

export interface DayRange {
  from: string;
  to: string;
}

/**
 * `?from=&to=` (YYYY-MM-DD, İstanbul günü, uçlar dahil). İkisi de yoksa son 30 gün; biri eksik, bozuk, ters ya da
 * 400 günden uzunsa null (uç 400 döner).
 */
export function resolveChannelRange(
  from: string | null | undefined,
  to: string | null | undefined,
  today: string = todayIso()
): DayRange | null {
  const hasFrom = from != null && from !== "";
  const hasTo = to != null && to !== "";
  if (!hasFrom && !hasTo) return { from: addDays(today, -(CHANNEL_REPORT_DEFAULT_DAYS - 1)), to: today };
  if (!hasFrom || !hasTo || !isIsoDate(from) || !isIsoDate(to)) return null;
  if (to < from || daysBetween(from, to) + 1 > CHANNEL_REPORT_MAX_DAYS) return null;
  return { from, to };
}

/** İstanbul günleri [from, to] → zaman damgası aralığı [başlangıç, bitişin ertesi günü) (Türkiye kalıcı +03:00). */
export function channelRangeBounds(range: DayRange): { start: string; end: string } {
  return { start: `${range.from}T00:00:00+03:00`, end: `${addDays(range.to, 1)}T00:00:00+03:00` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Getiren dağılımı
// ---------------------------------------------------------------------------------------------------------------------

/** Edoras `student_referrals` satırı (yalnız kaynak sütunları; öğrenci kimliği okunmaz). */
export interface ReferralRow {
  source: string;
  tutor_institution_id: string | null;
  institution_id: string | null;
  campaign_code_id: string | null;
}

export interface CampaignCodeRef {
  id: string;
  code: string;
  name: string;
  owner_name: string;
  owner_type: string;
}

export interface ChannelReferralItem {
  source: ReferralSource;
  /** Kurum / öğretmen kurumu / kampanya kodu kimliği. */
  id: string;
  /** Kurum adı, öğretmen adı (özel ders kurumunun adı = öğretmenin adı) ya da kampanya adı. Bulunamazsa null. */
  name: string | null;
  /** Yalnız kampanya kodunda. */
  code: string | null;
  ownerName: string | null;
  ownerType: CampaignOwnerType | null;
  count: number;
}

/** Satırın getireni (kaynağa göre doğru sütun); kaynak bilinmiyor ya da sütun boşsa null (sayılmaz). */
export function referralTarget(row: ReferralRow): { source: ReferralSource; id: string } | null {
  if (!isReferralSource(row.source)) return null;
  const id =
    row.source === "institution" ? row.institution_id : row.source === "campaign" ? row.campaign_code_id : row.tutor_institution_id;
  return id ? { source: row.source, id } : null;
}

/** Hangi kurum ve kampanya adlarının okunacağı (öğretmen daveti de kurum tablosundan: özel ders kurumu). */
export function referralLookupIds(rows: ReferralRow[]): { institutionIds: string[]; campaignIds: string[] } {
  const institutionIds = new Set<string>();
  const campaignIds = new Set<string>();
  for (const row of rows) {
    const target = referralTarget(row);
    if (!target) continue;
    (target.source === "campaign" ? campaignIds : institutionIds).add(target.id);
  }
  return { institutionIds: [...institutionIds], campaignIds: [...campaignIds] };
}

const collator = new Intl.Collator("tr", { sensitivity: "base" });

/** Getiren başına kayıt sayısı, çoktan aza; eşitlikte ada göre (Türkçe sıralama). */
export function buildReferralBreakdown(
  rows: ReferralRow[],
  institutionNames: ReadonlyMap<string, string>,
  campaigns: ReadonlyMap<string, CampaignCodeRef>
): ChannelReferralItem[] {
  const counts = new Map<string, { source: ReferralSource; id: string; count: number }>();
  for (const row of rows) {
    const target = referralTarget(row);
    if (!target) continue;
    const key = `${target.source}:${target.id}`;
    const current = counts.get(key);
    if (current) current.count += 1;
    else counts.set(key, { ...target, count: 1 });
  }
  const items = [...counts.values()].map(({ source, id, count }): ChannelReferralItem => {
    if (source === "campaign") {
      const c = campaigns.get(id);
      return {
        source,
        id,
        count,
        name: c?.name ?? null,
        code: c?.code ?? null,
        ownerName: c?.owner_name ?? null,
        ownerType: c && isCampaignOwnerType(c.owner_type) ? c.owner_type : null,
      };
    }
    return { source, id, count, name: institutionNames.get(id) ?? null, code: null, ownerName: null, ownerType: null };
  });
  return items.sort((a, b) => b.count - a.count || collator.compare(a.name ?? "", b.name ?? "") || a.id.localeCompare(b.id));
}

/** Kaynak türü başına toplam (üç tür de her zaman var). */
export function referralSourceTotals(items: ChannelReferralItem[]): Record<ReferralSource, number> {
  const totals = Object.fromEntries(REFERRAL_SOURCES.map((s) => [s, 0])) as Record<ReferralSource, number>;
  for (const item of items) totals[item.source] += item.count;
  return totals;
}

/** Kampanya kodu başına (tüm zamanlar) kayıt sayısı — Kampanya kodları listesindeki "Kayıt" sütunu. */
export function countReferralsByCampaign(rows: { campaign_code_id: string | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) if (row.campaign_code_id) out[row.campaign_code_id] = (out[row.campaign_code_id] ?? 0) + 1;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// "Nereden duydun?" dağılımı
// ---------------------------------------------------------------------------------------------------------------------

export interface HeardFromItem {
  value: HeardFrom;
  count: number;
}

/** Sekiz seçeneğin hepsi (0 dahil), çoktan aza; eşitlikte kayıt ekranındaki sıra. Listede olmayan değer sayılmaz. */
export function buildHeardFromBreakdown(rows: { heard_from: string }[]): HeardFromItem[] {
  const counts = new Map<HeardFrom, number>(HEARD_FROM_VALUES.map((v) => [v, 0]));
  for (const row of rows) if (isHeardFrom(row.heard_from)) counts.set(row.heard_from, (counts.get(row.heard_from) ?? 0) + 1);
  return HEARD_FROM_VALUES.map((value, order) => ({ value, count: counts.get(value) ?? 0, order }))
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map(({ value, count }) => ({ value, count }));
}
