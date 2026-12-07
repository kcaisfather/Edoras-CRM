/**
 * AI Koç web ödemeleri — CRM listesi, muhasebe dosyası (Excel) ve "İade edildi" işareti. Saf, framework'süz; tarayıcıda
 * da çalışır. Veri Edoras'ta (panel migration 420 `individual_web_payments`; okuma + iade lib/server/edoras.ts'te).
 *
 * Kararlar (B2C ödeme grill'i, 19.11 gece):
 *   • OD4: e-arşiv faturasını muhasebeci keser; CRM ona ödenen satırların dosyasını verir (ödeyen + tutar + KDV).
 *   • V5: iade PayTR panelinden ELLE yapılır; CRM satırı "iade edildi" işaretler → panel fonksiyonu
 *     `individual_refund_web_payment` öğrencinin AI Koç dönemini HEMEN kapatır — aynı döneme bağlı (süre uzatan) başka
 *     ödemeler olsa da. CRM bu sayıyı onaydan önce gösterir.
 *   • Para çekilip hak VERİLMEYEN üç sonuç (`store_conflict`, `account_gone`, `amount_mismatch`) "İade gerekir" görünür.
 *   • MS6 (panel 421): mağaza aboneliği web dönemini devraldıysa ödemede `takeover_at` + kalan gün oranında
 *     `refund_suggested_kurus` vardır → yine "İade gerekir" (önerilen tutarla). 421 uygulanmadan bu iki sütun okunmaz
 *     (sunucu eski sütunlara düşer, değerler null).
 *   • KI1 (07.12, panel 485): iade kısmi olabilir. İade edilen tutar kaydedilir; kısmi iadede ekip AI Koç açık mı kalsın
 *     seçer (yalnız hak verilmiş, döneme bağlı ödemede). Açık kalırsa ödeme `paid` kalır, satır "Kısmi iade" tutarını gösterir.
 *
 * ⚠️ Panel kopyaları (panelde değişirse burası da değişir):
 *   - `splitVatIncluded` ↔ panel `lib/individual-billing.ts` splitVatIncluded (testler aynı örnekleri kullanır:
 *     web-payments.test.ts ↔ panel scripts/individual-billing.test.ts).
 *   - `isWellFormedWebOrderId` ↔ panel `lib/individual-web-payment.ts` (420 `provider_order_id` kısıtı).
 *   - Durum / sonuç değerleri ↔ 420 `individual_web_payments.status` + `settle_outcome` kısıtları ve
 *     `individual_refund_web_payment` dönüşü (485: tutar + erişim seçimi); devir ↔ 421 `individual_apply_store_subscription` (MS6).
 */
import { z } from "zod";
import { addMonthsKey, isMonthKey, monthOfDay } from "@/lib/domain/costs/months";
import { todayIso } from "@/lib/domain/institutions/rules";
import type { CsvCell } from "@/lib/utils/csv";
import type { WebPayment } from "./types";

// ---------------------------------------------------------------------------------------------------------------------
// Panel kopyaları
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Panel `splitVatIncluded`: KDV DAHİL tutarı net + KDV'ye ayırır (kuruş; yuvarlama KDV'de, toplam korunur).
 * net = round(toplam × 100 / (100 + oran)), KDV = toplam − net.
 */
export function splitVatIncluded(totalKurus: number, ratePercent: number): { netKurus: number; vatKurus: number } {
  const netKurus = Math.round((totalKurus * 100) / (100 + ratePercent));
  return { netKurus, vatKurus: totalKurus - netKurus };
}

/** Panel `isWellFormedWebOrderId` (420: `^[A-Za-z0-9]{8,64}$`, PayTR merchant_oid). */
export function isWellFormedWebOrderId(raw: unknown): raw is string {
  return typeof raw === "string" && /^[A-Za-z0-9]{8,64}$/.test(raw);
}

// ---------------------------------------------------------------------------------------------------------------------
// Durum
// ---------------------------------------------------------------------------------------------------------------------

/** 420 `settle_outcome`: hak verildi. */
export const GRANTED_OUTCOMES = ["started", "extended", "replaced_gift"] as const;
/** 420 `settle_outcome`: para çekildi ama hak VERİLMEDİ → ELLE iade gerekir. */
export const NO_GRANT_OUTCOMES = ["store_conflict", "account_gone", "amount_mismatch"] as const;
export type GrantedOutcome = (typeof GRANTED_OUTCOMES)[number];
export type NoGrantOutcome = (typeof NO_GRANT_OUTCOMES)[number];
export type SettleOutcome = GrantedOutcome | NoGrantOutcome;

export function isNoGrantOutcome(value: unknown): value is NoGrantOutcome {
  return typeof value === "string" && (NO_GRANT_OUTCOMES as readonly string[]).includes(value);
}

function isGrantedOutcome(value: unknown): value is GrantedOutcome {
  return typeof value === "string" && (GRANTED_OUTCOMES as readonly string[]).includes(value);
}

/** Listede görünen ödeme durumları (420 `status`): bekleyen / düşen ödemeler listelenmez. */
export const LISTED_PAYMENT_STATUSES = ["paid", "refunded"] as const;
export type ListedPaymentStatus = (typeof LISTED_PAYMENT_STATUSES)[number];

/** Ekrandaki durum: Hak verildi / İade gerekir / İade edildi. */
export const WEB_PAYMENT_STATES = ["granted", "needs_refund", "refunded"] as const;
export type WebPaymentState = (typeof WEB_PAYMENT_STATES)[number];

/** Durum süzgeci (Tümü + üç durum); sıra ekrandaki sıra. */
export const WEB_PAYMENT_FILTERS = ["all", ...WEB_PAYMENT_STATES] as const;
export type WebPaymentFilter = (typeof WEB_PAYMENT_FILTERS)[number];

export function isWebPaymentFilter(value: unknown): value is WebPaymentFilter {
  return typeof value === "string" && (WEB_PAYMENT_FILTERS as readonly string[]).includes(value);
}

/**
 * İade edilmişse "İade edildi"; dönemi mağaza aboneliğine devredilmişse (MS6) "İade gerekir"; hak verilmişse "Hak
 * verildi"; değilse "İade gerekir". Ödenmiş ama sonucu boş ya da bilinmeyen satır da "İade gerekir" sayılır (420 her
 * ödemede sonucu yazar; yazmadıysa bir insan baksın).
 */
export function webPaymentState(status: string, settleOutcome: string | null, takeoverAt: string | null = null): WebPaymentState {
  if (status === "refunded") return "refunded";
  if (takeoverAt) return "needs_refund";
  return isGrantedOutcome(settleOutcome) ? "granted" : "needs_refund";
}

export function filterWebPayments<T extends { state: WebPaymentState }>(items: readonly T[], filter: WebPaymentFilter): T[] {
  return filter === "all" ? [...items] : items.filter((item) => item.state === filter);
}

export function countWebPaymentStates(items: readonly { state: WebPaymentState }[]): Record<WebPaymentFilter, number> {
  const counts: Record<WebPaymentFilter, number> = { all: items.length, granted: 0, needs_refund: 0, refunded: 0 };
  for (const item of items) counts[item.state] += 1;
  return counts;
}

// ---------------------------------------------------------------------------------------------------------------------
// Ay süzgeci (ödenme anının İstanbul ayı)
// ---------------------------------------------------------------------------------------------------------------------

/** `?month=YYYY-MM`; boşsa bugünün İstanbul ayı, bozuksa null (uç 400 döner). */
export function resolveWebPaymentMonth(raw: string | null | undefined, today: string = todayIso()): string | null {
  if (raw == null || raw === "") return monthOfDay(today);
  return isMonthKey(raw) ? raw : null;
}

/** İstanbul ayı → `paid_at` aralığı [ayın 1'i 00:00, sonraki ayın 1'i 00:00) — Türkiye kalıcı +03:00. */
export function webPaymentMonthBounds(month: string): { start: string; end: string } {
  return { start: `${month}-01T00:00:00+03:00`, end: `${addMonthsKey(month, 1)}-01T00:00:00+03:00` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Edoras satırı → liste satırı
// ---------------------------------------------------------------------------------------------------------------------

/** Edoras `individual_web_payments` satırı (yalnız listede kullanılan sütunlar). */
export interface WebPaymentRow {
  provider_order_id: string;
  user_id: string | null;
  product_id: string;
  months: number;
  amount_kurus: number;
  paid_total_kurus: number | null;
  vat_rate_percent: number;
  status: string;
  settle_outcome: string | null;
  payer_name: string;
  payer_email: string;
  payer_phone: string;
  payer_city: string;
  payer_district: string;
  period_start: string | null;
  period_end: string | null;
  subscription_id: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  refunded_by: string | null;
  /** 485 (KI1): PayTR'den iade edilen toplam, kuruş; kayıtsızsa ya da 485 yoksa null. */
  refunded_kurus: number | null;
  /** 421 (MS6): mağaza aboneliği bu ödemenin dönemini devraldığı an; 421 yoksa ya da devir yoksa null. */
  takeover_at: string | null;
  /** 421 (MS6): kullanılmayan gün oranında önerilen iade, kuruş; 421 yoksa ya da devir yoksa null. */
  refund_suggested_kurus: number | null;
}

/** 421 + 485 sütunları olmadan okunan satır (o migration'lar uygulanmadan önce). */
export type WebPaymentRow420 = Omit<WebPaymentRow, "takeover_at" | "refund_suggested_kurus" | "refunded_kurus">;

/** 421 / 485 yokken okunan satıra devir ve iade tutarı alanlarını boş ekler. */
export function withoutTakeover(row: WebPaymentRow420): WebPaymentRow {
  return { ...row, takeover_at: null, refund_suggested_kurus: null, refunded_kurus: null };
}

/** Edoras `students` satırı (ad için). */
export interface StudentNameRow {
  user_id: string | null;
  full_name: string | null;
}

/** Aynı hak dönemine bağlı ödemeler (kişinin bütün ödemeleri arasından; zincir = aynı `subscription_id`). */
export interface PeriodChainRow {
  provider_order_id: string;
  subscription_id: string | null;
  status: string;
}

/** Hesap → öğrenci adı. Bir hesabın birden çok öğrenci satırı olabilir (iki kurum); ilk dolu ad alınır. */
export function studentNameByUser(rows: readonly StudentNameRow[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of rows) {
    const name = row.full_name?.trim();
    if (row.user_id && name && !out.has(row.user_id)) out.set(row.user_id, name);
  }
  return out;
}

/** Dönem kimliği → o döneme bağlı, iade EDİLMEMİŞ (ödenmiş) sipariş numaraları. */
function paidOrdersByPeriod(chain: readonly PeriodChainRow[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const row of chain) {
    if (!row.subscription_id || row.status !== "paid") continue;
    const set = out.get(row.subscription_id) ?? new Set<string>();
    set.add(row.provider_order_id);
    out.set(row.subscription_id, set);
  }
  return out;
}

/** En yeni ödeme üstte; aynı anda ödenenler sipariş numarasına göre (kararlı sıra). */
function newestPaidFirst(a: WebPaymentRow, b: WebPaymentRow): number {
  const diff = Date.parse(b.paid_at ?? "") - Date.parse(a.paid_at ?? "");
  if (Number.isFinite(diff) && diff !== 0) return diff;
  return a.provider_order_id < b.provider_order_id ? -1 : a.provider_order_id > b.provider_order_id ? 1 : 0;
}

/**
 * Liste satırları: öğrenci adı (hesap silinmişse "hesap silinmiş"), durum ve aynı döneme bağlı DİĞER ödenmiş ödeme sayısı
 * (iade işareti onları da etkiler). Bekleyen / düşen satırlar atılır; en yeni ödeme üstte.
 */
export function buildWebPayments(
  rows: readonly WebPaymentRow[],
  studentNames: ReadonlyMap<string, string>,
  chain: readonly PeriodChainRow[]
): WebPayment[] {
  const periods = paidOrdersByPeriod(chain);
  return rows
    .filter((row) => (LISTED_PAYMENT_STATUSES as readonly string[]).includes(row.status) && row.paid_at)
    .sort(newestPaidFirst)
    .map((row) => {
      const onPeriod = row.subscription_id ? periods.get(row.subscription_id) : undefined;
      const others = onPeriod ? [...onPeriod].filter((id) => id !== row.provider_order_id).length : 0;
      return {
        orderId: row.provider_order_id,
        paidAt: row.paid_at as string,
        payer: {
          name: row.payer_name,
          email: row.payer_email,
          phone: row.payer_phone,
          city: row.payer_city,
          district: row.payer_district,
        },
        accountDeleted: row.user_id === null,
        studentName: row.user_id ? (studentNames.get(row.user_id) ?? null) : null,
        productId: row.product_id,
        months: row.months,
        amountKurus: row.amount_kurus,
        paidTotalKurus: row.paid_total_kurus,
        vatRatePercent: row.vat_rate_percent,
        status: row.status as ListedPaymentStatus,
        settleOutcome: isGrantedOutcome(row.settle_outcome) || isNoGrantOutcome(row.settle_outcome) ? row.settle_outcome : null,
        state: webPaymentState(row.status, row.settle_outcome, row.takeover_at),
        periodStart: row.period_start,
        periodEnd: row.period_end,
        hasPeriod: row.subscription_id !== null,
        otherPaidOnPeriod: others,
        refundedAt: row.refunded_at,
        refundedBy: row.refunded_by,
        refundedKurus: row.refunded_kurus ?? null,
        takeoverAt: row.takeover_at,
        refundSuggestedKurus: row.takeover_at ? row.refund_suggested_kurus : null,
      };
    });
}

// ---------------------------------------------------------------------------------------------------------------------
// Gösterim + muhasebe dosyası (Excel TR: ";" ayraç, ondalık virgül — lib/utils/csv.ts)
// ---------------------------------------------------------------------------------------------------------------------

/** Ürün adı: "AI Koç · 1 ay" (panel AI_COACH_WEB_PRODUCTS etiketleriyle aynı biçim). */
export function webPaymentProductLabel(months: number): string {
  return `AI Koç · ${months} ay`;
}

/** Kuruş → Excel TR tutarı ("291,67"); kayan nokta yok. */
export function kurusToExcel(kurus: number | null | undefined): string {
  if (kurus == null || !Number.isFinite(kurus)) return "";
  const value = Math.round(kurus);
  const abs = Math.abs(value);
  return `${value < 0 ? "-" : ""}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** "05321234567" → "0532 123 45 67" (Excel baştaki 0'ı silmesin diye boşluklu); başka biçim olduğu gibi. */
export function formatPayerPhone(phone: string): string {
  const m = /^(0\d{3})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

const ISTANBUL_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Zaman damgası → "19.11.2026 14:05" (İstanbul). Boş ya da bozuksa "". */
export function formatIstanbulDateTime(at: string | null | undefined): string {
  if (!at) return "";
  const ms = Date.parse(at);
  if (!Number.isFinite(ms)) return "";
  const parts = Object.fromEntries(ISTANBUL_DATE_TIME.formatToParts(ms).map((p) => [p.type, p.value]));
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Muhasebe dosyasındaki durum adları (ekrandakiyle aynı — messages/features/individual.tr.json webPayments.states). */
export const WEB_PAYMENT_STATE_LABELS: Record<WebPaymentState, string> = {
  granted: "Hak verildi",
  needs_refund: "İade gerekir",
  refunded: "İade edildi",
};

/** Muhasebe dosyasının başlığı — bir ödeme bir satır (OD4). */
export const WEB_PAYMENT_EXCEL_HEADER = [
  "Ödeme tarihi",
  "Sipariş no",
  "Ödeyen ad soyad",
  "E-posta",
  "Telefon",
  "İl",
  "İlçe",
  "Ürün",
  "KDV dahil tutar (TL)",
  "KDV oranı (%)",
  "Net tutar (TL)",
  "KDV tutarı (TL)",
  "Çekilen tutar (TL)",
  "Durum",
  "İade tarihi",
  "Önerilen iade (TL)",
  "İade edilen (TL)",
] as const;

/**
 * Bir ödeme → muhasebe satırı. KDV ayrımı satış fiyatından (KDV dahil `amount_kurus`, satış anındaki oran); çekilen
 * tutar ayrı sütunda (sağlayıcının bildirdiği, fiyattan farklı olabilir). "Önerilen iade" yalnız mağazaya devredilen
 * ödemede (MS6; kısmi iade olabilir) dolu. Metin hücreleri `toCsv` formül kaçışından geçer.
 */
export function webPaymentExcelRow(p: WebPayment): CsvCell[] {
  const { netKurus, vatKurus } = splitVatIncluded(p.amountKurus, p.vatRatePercent);
  return [
    formatIstanbulDateTime(p.paidAt),
    p.orderId,
    p.payer.name,
    p.payer.email,
    formatPayerPhone(p.payer.phone),
    p.payer.city,
    p.payer.district,
    webPaymentProductLabel(p.months),
    kurusToExcel(p.amountKurus),
    p.vatRatePercent,
    kurusToExcel(netKurus),
    kurusToExcel(vatKurus),
    kurusToExcel(p.paidTotalKurus),
    WEB_PAYMENT_STATE_LABELS[p.state],
    formatIstanbulDateTime(p.refundedAt),
    kurusToExcel(p.refundSuggestedKurus),
    kurusToExcel(p.refundedKurus),
  ];
}

/** Dosya adı: ai-koc-web-odemeleri-2026-11 (+ süzgeç). */
export function webPaymentExportFilename(month: string, filter: WebPaymentFilter): string {
  const suffix: Record<WebPaymentFilter, string> = { all: "", granted: "-hak-verildi", needs_refund: "-iade-gerekir", refunded: "-iade-edildi" };
  return `ai-koc-web-odemeleri-${month}${suffix[filter]}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// İade işareti (420 / 485 `individual_refund_web_payment`)
// ---------------------------------------------------------------------------------------------------------------------

/** İade edilebilecek kalan tutar: fiilen çekilen (bilinmiyorsa satış fiyatı) eksi daha önce kaydedilen. */
export function refundableKurus(p: Pick<WebPayment, "amountKurus" | "paidTotalKurus" | "refundedKurus">): number {
  return Math.max(0, (p.paidTotalKurus ?? p.amountKurus) - (p.refundedKurus ?? 0));
}

/** Pencerede hazır gelen tutar: mağazaya devirde önerilen iade (kalanı aşmaz), yoksa kalanın tamamı. */
export function defaultRefundKurus(
  p: Pick<WebPayment, "amountKurus" | "paidTotalKurus" | "refundedKurus" | "takeoverAt" | "refundSuggestedKurus">
): number {
  const rest = refundableKurus(p);
  const suggested = p.takeoverAt ? p.refundSuggestedKurus : null;
  return suggested && suggested > 0 ? Math.min(suggested, rest) : rest;
}

/** "350", "350,5", "1.250,00" → kuruş. Boş, sıfır, eksi ya da okunamayan → null. Kayan nokta yok. */
export function parseRefundAmount(text: string): number | null {
  const m = /^(\d{1,3}(?:\.\d{3})+|\d{1,7})(?:,(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const kurus = Number(m[1].replaceAll(".", "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return kurus > 0 ? kurus : null;
}

/**
 * Ekip "AI Koç açık kalsın / kapansın" seçebilir mi: yalnız tutar kalandan AZ ve ödeme süren bir hak vermişse. Tam iadede
 * ve hak verilmeyen / mağazaya devredilen ödemede seçim yoktur (işaret ödemeyi `refunded` yapar).
 */
export function canKeepAccess(p: Pick<WebPayment, "state" | "hasPeriod" | "amountKurus" | "paidTotalKurus" | "refundedKurus">, amountKurus: number | null): boolean {
  return p.state === "granted" && p.hasPeriod && amountKurus !== null && amountKurus < refundableKurus(p);
}

/** `previousKurus` = ekranda görülen "şimdiye kadar iade edilen"; arada değiştiyse veritabanı işlevi reddeder. */
export const refundInputSchema = z.object({
  amountKurus: z.number().int().positive().max(100_000_000),
  closeAccess: z.boolean(),
  previousKurus: z.number().int().min(0).max(100_000_000),
});
export type RefundInput = z.infer<typeof refundInputSchema>;

export const REFUND_OUTCOMES = [
  "refunded",
  "partially_refunded",
  "already_refunded",
  "not_paid",
  "unknown_order",
  "invalid_amount",
  "changed",
] as const;
export type RefundOutcome = (typeof REFUND_OUTCOMES)[number];

export interface RefundResult {
  outcome: RefundOutcome;
  /** Öğrencinin açık AI Koç dönemi bu işaretle kapandı mı. */
  accessClosed: boolean;
}

/** Fonksiyonun jsonb dönüşü → sonuç; tanınmayan biçimde null (uç 500 döner). */
export function parseRefundResult(data: unknown): RefundResult | null {
  if (!data || typeof data !== "object") return null;
  const outcome = (data as { outcome?: unknown }).outcome;
  if (typeof outcome !== "string" || !(REFUND_OUTCOMES as readonly string[]).includes(outcome)) return null;
  return { outcome: outcome as RefundOutcome, accessClosed: (data as { access_closed?: unknown }).access_closed === true };
}

export type RefundTone = "success" | "info" | "error";

/** Sonuç → ekranda gösterilecek Türkçe metin + bildirim türü. */
export function refundOutcomeMessage(result: RefundResult): { tone: RefundTone; text: string } {
  switch (result.outcome) {
    case "refunded":
      return result.accessClosed
        ? { tone: "success", text: "İade edildi olarak işaretlendi. Öğrencinin AI Koç erişimi kapatıldı." }
        : { tone: "success", text: "İade edildi olarak işaretlendi. Açık bir AI Koç dönemi yoktu; erişim değişmedi." };
    case "partially_refunded":
      return { tone: "success", text: "Kısmi iade kaydedildi. Öğrencinin AI Koç erişimi açık kaldı." };
    case "already_refunded":
      return { tone: "info", text: "Bu ödeme zaten iade edildi olarak işaretliydi." };
    case "not_paid":
      return { tone: "error", text: "Bu ödeme tamamlanmamış; iade edildi olarak işaretlenemez." };
    case "unknown_order":
      return { tone: "error", text: "Bu sipariş numarasıyla bir ödeme bulunamadı." };
    case "invalid_amount":
      return { tone: "error", text: "İade tutarı kalan tutardan büyük olamaz." };
    case "changed":
      return { tone: "error", text: "Bu ödemeye arada başka bir iade kaydedildi. Listeyi yenileyip tekrar deneyin." };
  }
}
