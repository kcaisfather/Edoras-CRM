/**
 * AI Koç mağaza abonelikleri (Apple / Google) — CRM "Mağaza" sekmesi, SALT OKUNUR. Saf, framework'süz; tarayıcıda da
 * çalışır. Veri Edoras'ta (panel 403 `individual_subscriptions` + 421 sütunları; okuma lib/server/edoras.ts'te).
 *
 * Kararlar (B2C mağaza grill'i MS1–MS8 + CRM sekmesi MC1–MC3, 20.11):
 *   • Bir satır = bir mağaza aboneliği (`platform` ios | android); web / hediye satırları burada YOK (Web ödemeleri sekmesi).
 *   • MC1: etkin (`active` / `grace`) ama HİÇBİR hesaba bağlı olmayan satır ayrı grup "Bağlanamadı": çift abonelik
 *     (`claimed_user_id` = hesapta başka abonelik etkin; Google yalnız onaylanmamış YENİ alımı 3 günde kendisi iade eder — askıdan dönen eski abonelik iade edilmez (panel H1/HK5 20.11); Apple'da öğrenci Apple'dan ister)
 *     ya da hesap silinmiş / satın alma bir hesaba bağlanamamış. Para alınıyor ama AI Koç açılmıyor → üstte uyarı.
 *   • MC2: süzgeç SUNUCUDA, sayfalı (durum grubu + platform + deneme ortamı); en yeni üstte (oluşturulma anı — L8 20.11:
 *     güncellenme anı sayfa gezerken satırı kaydırıyordu).
 *   • MC3: Excel YOK — tutar bu tabloda değil, muhasebe App Store Connect / Play Console raporunu kullanır.
 *
 * ⚠️ Panel kopyaları (panelde değişirse burası da değişir):
 *   - `STORE_PRODUCT_MONTHS` ↔ panel `lib/individual-billing.ts` AI_COACH_WEB_PRODUCTS (mağaza aynı ürün kimliklerini
 *     kullanır — panel `lib/individual-store-billing.ts` AI_COACH_STORE_PRODUCT_IDS).
 *   - Durum / platform / ortam değerleri ↔ 403 + 420 + 421 `individual_subscriptions` kısıtları.
 */
import type { StoreSubscription } from "./types";
import { webPaymentProductLabel } from "./web-payments";

// ---------------------------------------------------------------------------------------------------------------------
// Değerler (Edoras kısıtları)
// ---------------------------------------------------------------------------------------------------------------------

export const STORE_PLATFORMS = ["ios", "android"] as const;
export type StorePlatform = (typeof STORE_PLATFORMS)[number];

/** 403 `status`: active = açık, grace = tahsilat düştü ama ek süre (erişim açık, MS3), expired = bitti, refunded = iade (MS4). */
export const STORE_STATUSES = ["active", "grace", "expired", "refunded"] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

/** Erişim veren durumlar (panel subscriptionGrantsAccess: grace = active). */
export const LIVE_STORE_STATUSES = ["active", "grace"] as const satisfies readonly StoreStatus[];

/** Panel ürün kimliği → ay. Bilinmeyen kimlik ham hâliyle gösterilir. */
export const STORE_PRODUCT_MONTHS: Readonly<Record<string, number>> = {
  edoras_ai_koc_aylik: 1,
  edoras_ai_koc_3ay: 3,
};

export function storeProductLabel(productId: string): string {
  const months = STORE_PRODUCT_MONTHS[productId];
  return months ? webPaymentProductLabel(months) : productId;
}

// ---------------------------------------------------------------------------------------------------------------------
// Grup + süzgeç
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Ekrandaki grup: Etkin (etkin + ek süre, bir hesaba bağlı) / Bağlanamadı (etkin ama hesapsız) / İade edildi / Bitti.
 * Dört grup bütün satırları ayrık böler (403 `status` kısıtı yalnız dört değer kabul eder).
 */
export const STORE_GROUPS = ["live", "unbound", "refunded", "expired"] as const;
export type StoreGroup = (typeof STORE_GROUPS)[number];

/** Durum süzgeci (dört grup + Tümü); sıra ekrandaki sıra, varsayılan "Etkin". */
export const STORE_GROUP_FILTERS = ["live", "unbound", "refunded", "expired", "all"] as const;
export type StoreGroupFilter = (typeof STORE_GROUP_FILTERS)[number];
export const DEFAULT_STORE_GROUP: StoreGroupFilter = "live";

export const STORE_PLATFORM_FILTERS = ["all", ...STORE_PLATFORMS] as const;
export type StorePlatformFilter = (typeof STORE_PLATFORM_FILTERS)[number];

export function isStoreGroupFilter(value: unknown): value is StoreGroupFilter {
  return typeof value === "string" && (STORE_GROUP_FILTERS as readonly string[]).includes(value);
}

export function isStorePlatformFilter(value: unknown): value is StorePlatformFilter {
  return typeof value === "string" && (STORE_PLATFORM_FILTERS as readonly string[]).includes(value);
}

export function storeGroup(status: string, userId: string | null): StoreGroup {
  if (status === "refunded") return "refunded";
  if ((LIVE_STORE_STATUSES as readonly string[]).includes(status)) return userId ? "live" : "unbound";
  return "expired";
}

/** Sunucu sorgusunun süzgeci (lib/server/edoras.ts bunu Supabase süzgecine çevirir). */
export interface StoreGroupWhere {
  statuses: readonly StoreStatus[] | null;
  /** true = `user_id is not null`, false = `user_id is null`, null = bakılmaz. */
  bound: boolean | null;
}

export function storeGroupWhere(group: StoreGroupFilter): StoreGroupWhere {
  switch (group) {
    case "live":
      return { statuses: LIVE_STORE_STATUSES, bound: true };
    case "unbound":
      return { statuses: LIVE_STORE_STATUSES, bound: false };
    case "refunded":
      return { statuses: ["refunded"], bound: null };
    case "expired":
      return { statuses: ["expired"], bound: null };
    case "all":
      return { statuses: null, bound: null };
  }
}

/** Sayfa başına satır (MC2). */
export const STORE_PAGE_SIZE = 100;
/** Sayfa numarası üst sınırı (0'dan başlar) — bozuk / kötü niyetli `page` uzun aralık taraması yaptırmasın. */
export const STORE_MAX_PAGE = 999;

export interface StoreSubscriptionQuery {
  group: StoreGroupFilter;
  platform: StorePlatformFilter;
  /** Deneme ortamı (Apple sandbox / Google lisans testi) satırları da gelsin mi; varsayılan HAYIR. */
  includeSandbox: boolean;
  /** 0'dan başlar. */
  page: number;
}

/**
 * `?group&platform&sandbox&page` → sorgu; boş parametre varsayılana düşer, bozuk değerde null (uç 400 döner).
 * `sandbox`: "1" = deneme satırları da gelsin, "0" ya da boş = gelmesin.
 */
export function parseStoreSubscriptionQuery(params: URLSearchParams): StoreSubscriptionQuery | null {
  const group = params.get("group") || DEFAULT_STORE_GROUP;
  const platform = params.get("platform") || "all";
  const sandbox = params.get("sandbox") || "0";
  const pageRaw = params.get("page") || "0";
  if (!isStoreGroupFilter(group) || !isStorePlatformFilter(platform)) return null;
  if (sandbox !== "0" && sandbox !== "1") return null;
  if (!/^\d{1,4}$/.test(pageRaw)) return null;
  const page = Number(pageRaw);
  if (page > STORE_MAX_PAGE) return null;
  return { group, platform, includeSandbox: sandbox === "1", page };
}

/** Sayfa → `range(from, to)` (uçlar dahil). */
export function storePageRange(page: number, pageSize: number = STORE_PAGE_SIZE): { from: number; to: number } {
  return { from: page * pageSize, to: page * pageSize + pageSize - 1 };
}

// ---------------------------------------------------------------------------------------------------------------------
// Edoras satırı → liste satırı
// ---------------------------------------------------------------------------------------------------------------------

/** Edoras `individual_subscriptions` satırı (yalnız mağaza sekmesinde kullanılan sütunlar; 421 sütunları dahil). */
export interface StoreSubscriptionRow {
  id: string;
  user_id: string | null;
  claimed_user_id: string | null;
  platform: string;
  product_id: string;
  status: string;
  current_period_end: string | null;
  auto_renew: boolean | null;
  environment: string;
  created_at: string;
  updated_at: string;
  store_synced_at: string | null;
}

/**
 * Hesap bağı: `account` (bir hesaba bağlı) · `duplicate` (çift abonelik — sahibi `claimed_user_id`) · `none` (hesap
 * silinmiş ya da satın alma bir hesaba bağlanamamış; ikisi veriden ayırt edilemez).
 */
export type StoreBinding = "account" | "duplicate" | "none";

/** Dört grubun sayısı → süzgeç sayıları (Tümü = toplam; gruplar ayrık). */
export function storeGroupCounts(counts: Record<StoreGroup, number>): Record<StoreGroupFilter, number> {
  return { ...counts, all: counts.live + counts.unbound + counts.refunded + counts.expired };
}

function isStorePlatform(value: string): value is StorePlatform {
  return (STORE_PLATFORMS as readonly string[]).includes(value);
}

function isStoreStatus(value: string): value is StoreStatus {
  return (STORE_STATUSES as readonly string[]).includes(value);
}

/**
 * Satırlar → liste. Sunucu yalnız ios/android satırı okur; yine de kısıtın dışında kalan (bilinmeyen platform / durum)
 * satır atılır ki ekran çökmesin. Sıra sunucunun sırası (en yeni üstte).
 */
export function buildStoreSubscriptions(
  rows: readonly StoreSubscriptionRow[],
  studentNames: ReadonlyMap<string, string>
): StoreSubscription[] {
  const out: StoreSubscription[] = [];
  for (const row of rows) {
    if (!isStorePlatform(row.platform) || !isStoreStatus(row.status)) continue;
    const owner = row.user_id ?? row.claimed_user_id;
    const binding: StoreBinding = row.user_id ? "account" : row.claimed_user_id ? "duplicate" : "none";
    out.push({
      id: row.id,
      platform: row.platform,
      productId: row.product_id,
      productLabel: storeProductLabel(row.product_id),
      status: row.status,
      group: storeGroup(row.status, row.user_id),
      binding,
      studentName: owner ? (studentNames.get(owner) ?? null) : null,
      periodEnd: row.current_period_end,
      autoRenew: row.auto_renew,
      sandbox: row.environment === "sandbox",
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      syncedAt: row.store_synced_at,
    });
  }
  return out;
}

/** Ad aranacak hesaplar: bağlı hesap + çift abonelikte sahip. */
export function storeOwnerIds(rows: readonly StoreSubscriptionRow[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const owner = row.user_id ?? row.claimed_user_id;
    if (owner) ids.add(owner);
  }
  return [...ids];
}
