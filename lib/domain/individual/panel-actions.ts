/**
 * Kullanıcı kartının iki düğmesi panelin BİREYSEL sunucusunu çağırır (G9 CG3, 20.11): "Mağazadan yeniden çek" ve
 * "Hesabı sil". CRM'de mağaza anahtarı yoktur; tek sır `EDORAS_CRM_INTERNAL_SECRET` (panelde `CRM_INTERNAL_SECRET`).
 * Bu dosya saf: adres düzeltme + yanıt yorumu (çağrı lib/server/individual-panel.ts'te).
 *
 * Sözleşme (panel `utils/supabase/individual-crm-support.ts` + `lib/individual-crm-support.ts`):
 *   POST {URL}/api/public/crm-individual/store-resync   { subscriptionId }
 *     200 { result: "applied", status, periodEnd, outcome } | { result: "not_found" } | { result: "unknown_product" }
 *     400 / 403 (sır) / 404 / 502 (mağaza) / 503 { code: "not_configured" } (sır) / 503 { code: "store_not_configured" }
 *     (mağaza anahtarı ya da 421 yok) — hepsi { error }.
 *   POST {URL}/api/public/crm-individual/delete-account { userId, acknowledgeSubscription }
 *     200 { deleted: true }
 *     409 { code: "active_subscription" | "institution_record" | "staff_account" } · 404 { code: "not_individual" }
 *     400 / 403 / 500 / 503 { code: "not_configured" } — hepsi { error }.
 *
 * Eşleme: 403 ve 503 `not_configured` → CONFIG_MISSING (sır sızmaz; ekran "Bireysel sunucu henüz kurulmadı."); ağ hatası,
 * zaman aşımı ve metinsiz 5xx → INDIVIDUAL_SERVER_UNREACHABLE; panelin Türkçe `error` metni `fields.message` ile geçer.
 * Yeniden çekmede 503 `store_not_configured` → 503 INDIVIDUAL_PANEL_ERROR + "App Store / Google Play bağlantısı kurulmadı"
 * (bireysel sunucu çalışıyor, eksik olan mağaza bağlantısı — "Bireysel sunucu kurulmadı" demek yanıltırdı).
 */
import type { ApiErrorCode } from "@/lib/api/error-codes";
import { STORE_STATUSES, type StoreStatus } from "./store-subscriptions";

export const CRM_SECRET_HEADER = "x-edoras-crm-secret";
export const STORE_RESYNC_PATH = "/api/public/crm-individual/store-resync";
export const DELETE_ACCOUNT_PATH = "/api/public/crm-individual/delete-account";
/**
 * Panel çağrılarının zaman aşımı (L1 20.11). Panelin her mağaza çağrısı 10 sn sınırlı; yeniden çekme en çok iki çağrı
 * (oku + Google onayı). Silme her Google aboneliği için iptal + durum okuması (~20 sn) + veritabanı + Auth silmesi yapar —
 * 15 sn'de keserse CRM "ulaşılamadı" der ama silme panelde sürer ve tamamlanır.
 */
export const STORE_RESYNC_TIMEOUT_MS = 30_000;
export const DELETE_ACCOUNT_TIMEOUT_MS = 90_000;

/** Silme çağrısı zaman aşımına uğradı: panel silmeyi bitirmiş olabilir — yönetici kartı yeniden arayıp bakmalı. */
export const DELETE_TIMEOUT_MESSAGE =
  "Bireysel sunucu zamanında yanıt vermedi; silme yine de tamamlanmış olabilir. Kullanıcıyı yeniden arayıp kontrol " +
  "edin, hesap duruyorsa silmeyi yeniden deneyin.";
/** Panel `store_not_configured` metin göndermezse gösterilen metin. */
export const STORE_NOT_CONFIGURED_MESSAGE = "Bu sunucuda App Store / Google Play bağlantısı henüz kurulmadı.";
/** Panelden geçirilen hata metninin üst sınırı. */
const MAX_PANEL_MESSAGE = 500;

/** `EDORAS_INDIVIDUAL_URL` → kökü (sondaki `/` atılır); http(s) adresi değilse null (uç 503 CONFIG_MISSING). */
export function normalizeIndividualUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim().replace(/\/+$/, "");
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.search || url.hash || url.username || url.password) return null;
  } catch {
    return null;
  }
  return value;
}

export type StoreResyncResult =
  | { result: "applied"; status: StoreStatus; periodEnd: string | null; outcome: string }
  | { result: "not_found" }
  | { result: "unknown_product" };

/** Uca dönen hata (sunucu HttpError'a çevirir; `message` → `fields.message`). */
export interface PanelCallError {
  status: number;
  code: ApiErrorCode;
  message: string | null;
  /** Log için güvenli özet (panel durumu + kodu; metin yazılmaz). */
  reason: string;
}

export type PanelCallOutcome<T> = { ok: true; value: T } | { ok: false; error: PanelCallError };

function field(body: unknown, key: string): unknown {
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>)[key] : undefined;
}

/** Panelin Türkçe hata metni (kırpılmış, en çok 500 karakter); yoksa null. */
export function panelErrorText(body: unknown): string | null {
  const value = field(body, "error");
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, MAX_PANEL_MESSAGE) : null;
}

function panelErrorCode(body: unknown): string | null {
  const value = field(body, "code");
  return typeof value === "string" && /^[a-z_]{1,40}$/.test(value) ? value : null;
}

/** İki ucun ortak hata eşlemesi. */
function commonError(status: number, body: unknown): PanelCallError {
  const message = panelErrorText(body);
  const code = panelErrorCode(body);
  const reason = `panel:${status}${code ? `:${code}` : ""}`;
  if (status === 403) return { status: 503, code: "CONFIG_MISSING", message: null, reason };
  if (status === 503 && code === "not_configured") return { status: 503, code: "CONFIG_MISSING", message: null, reason };
  // Vekil sunucunun (Traefik) sayfası ya da çökmüş uygulama: metin yok → ulaşılamadı.
  if (status >= 500 && !message) return { status: 502, code: "INDIVIDUAL_SERVER_UNREACHABLE", message: null, reason };
  const passed = [400, 404, 409, 500, 502].includes(status) ? status : 502;
  return { status: passed, code: "INDIVIDUAL_PANEL_ERROR", message, reason };
}

const UNEXPECTED = (what: string): PanelCallError => ({ status: 500, code: "INTERNAL", message: null, reason: `panel:${what}:unexpected` });

function isStoreStatus(value: unknown): value is StoreStatus {
  return typeof value === "string" && (STORE_STATUSES as readonly string[]).includes(value);
}

/** 200 gövdesi → sonuç; sözleşme dışı biçimde null. */
export function parseStoreResyncBody(body: unknown): StoreResyncResult | null {
  const result = field(body, "result");
  if (result === "not_found" || result === "unknown_product") return { result };
  if (result !== "applied") return null;
  const status = field(body, "status");
  const periodEnd = field(body, "periodEnd");
  const outcome = field(body, "outcome");
  if (!isStoreStatus(status) || (periodEnd !== null && typeof periodEnd !== "string") || typeof outcome !== "string") return null;
  return { result: "applied", status, periodEnd, outcome };
}

export function interpretStoreResyncResponse(status: number, body: unknown): PanelCallOutcome<StoreResyncResult> {
  if (status === 200) {
    const value = parseStoreResyncBody(body);
    return value ? { ok: true, value } : { ok: false, error: UNEXPECTED("resync") };
  }
  if (status === 503 && panelErrorCode(body) === "store_not_configured") {
    const message = panelErrorText(body) ?? STORE_NOT_CONFIGURED_MESSAGE;
    return { ok: false, error: { status: 503, code: "INDIVIDUAL_PANEL_ERROR", message, reason: "panel:503:store_not_configured" } };
  }
  return { ok: false, error: commonError(status, body) };
}

export function interpretDeleteAccountResponse(status: number, body: unknown): PanelCallOutcome<{ deleted: true }> {
  if (status === 200) {
    return field(body, "deleted") === true ? { ok: true, value: { deleted: true } } : { ok: false, error: UNEXPECTED("delete") };
  }
  const code = panelErrorCode(body);
  const message = panelErrorText(body);
  const reason = `panel:${status}${code ? `:${code}` : ""}`;
  if (status === 409 && code === "active_subscription") {
    return { ok: false, error: { status: 409, code: "INDIVIDUAL_ACTIVE_SUBSCRIPTION", message, reason } };
  }
  if ((status === 409 && (code === "institution_record" || code === "staff_account")) || (status === 404 && code === "not_individual")) {
    return { ok: false, error: { status: 409, code: "INDIVIDUAL_NOT_DELETABLE", message, reason } };
  }
  return { ok: false, error: commonError(status, body) };
}

/** Genel 200 + ayrıştırıcı yorumu (Okul raporları, görev 127): 409 vb. panel metniyle INDIVIDUAL_PANEL_ERROR olur. */
export function interpretPanelJsonResponse<T>(
  status: number,
  body: unknown,
  parse: (body: unknown) => T | null,
  what: string
): PanelCallOutcome<T> {
  if (status === 200) {
    const value = parse(body);
    return value ? { ok: true, value } : { ok: false, error: UNEXPECTED(what) };
  }
  return { ok: false, error: commonError(status, body) };
}
