import "server-only";

import { HttpError } from "@/lib/api/server";
import {
  CRM_SECRET_HEADER,
  DELETE_ACCOUNT_PATH,
  DELETE_ACCOUNT_TIMEOUT_MS,
  DELETE_TIMEOUT_MESSAGE,
  STORE_RESYNC_PATH,
  STORE_RESYNC_TIMEOUT_MS,
  interpretDeleteAccountResponse,
  interpretStoreResyncResponse,
  normalizeIndividualUrl,
  type PanelCallError,
  type PanelCallOutcome,
  type StoreResyncResult,
} from "@/lib/domain/individual/panel-actions";

/**
 * Panelin BİREYSEL sunucusuna (G9 CG3) giden iki iç çağrı — "Mağazadan yeniden çek" ve "Hesabı sil". CRM'de mağaza
 * anahtarı yoktur; tek sır `EDORAS_CRM_INTERNAL_SECRET` başlıkta gider (panelde `CRM_INTERNAL_SECRET`). Ortam:
 *   EDORAS_INDIVIDUAL_URL        — bireysel sunucunun kökü (ör. https://bireysel.edorasapp.ai; sondaki `/` atılır)
 *   EDORAS_CRM_INTERNAL_SECRET   — panelle ortak sır
 * Biri boşsa 503 CONFIG_MISSING (arama ve kart yine çalışır). Yanıt yorumu saf: lib/domain/individual/panel-actions.ts.
 * Sır, panelin hata gövdesi ve kişisel veri loglanmaz; yalnız durum kodu (`reason`).
 */

function panelConfig(): { baseUrl: string; secret: string } {
  const baseUrl = normalizeIndividualUrl(process.env.EDORAS_INDIVIDUAL_URL);
  if (!baseUrl) throw new HttpError(503, "CONFIG_MISSING", undefined, "env:EDORAS_INDIVIDUAL_URL");
  const secret = process.env.EDORAS_CRM_INTERNAL_SECRET?.trim();
  if (!secret) throw new HttpError(503, "CONFIG_MISSING", undefined, "env:EDORAS_CRM_INTERNAL_SECRET");
  return { baseUrl, secret };
}

/**
 * JSON POST. Ağ hatası / zaman aşımı / yönlendirme → 502 INDIVIDUAL_SERVER_UNREACHABLE (`reason` panel:timeout |
 * panel:network). Zaman aşımında `timeoutMessage` verildiyse ekrana o metin gider (silme: sonuç bilinmiyor).
 */
async function postToPanel(
  path: string,
  payload: unknown,
  options: { timeoutMs: number; timeoutMessage?: string }
): Promise<{ status: number; body: unknown }> {
  const { baseUrl, secret } = panelConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", [CRM_SECRET_HEADER]: secret },
      body: JSON.stringify(payload),
      cache: "no-store",
      // Sır başlığı başka bir adrese taşınmasın: yönlendirme hata sayılır.
      redirect: "error",
      signal: controller.signal,
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: res.status, body };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "AbortError";
    const fields = timedOut && options.timeoutMessage ? { message: options.timeoutMessage } : undefined;
    throw new HttpError(502, "INDIVIDUAL_SERVER_UNREACHABLE", fields, timedOut ? PANEL_TIMEOUT_REASON : "panel:network");
  } finally {
    clearTimeout(timer);
  }
}

function toHttpError(error: PanelCallError): HttpError {
  return new HttpError(error.status, error.code, error.message ? { message: error.message } : undefined, error.reason);
}

function unwrap<T>(outcome: PanelCallOutcome<T>): T {
  if (outcome.ok) return outcome.value;
  throw toHttpError(outcome.error);
}

/** `HttpError.reason`: çağrı zaman aşımına uğradı (panelde işlem sürmüş / bitmiş olabilir). */
export const PANEL_TIMEOUT_REASON = "panel:timeout";

/** Mağaza aboneliğini Apple / Google'dan yeniden okut (panel yazar). */
export async function requestPanelStoreResync(subscriptionId: string): Promise<StoreResyncResult> {
  const { status, body } = await postToPanel(STORE_RESYNC_PATH, { subscriptionId }, { timeoutMs: STORE_RESYNC_TIMEOUT_MS });
  return unwrap(interpretStoreResyncResponse(status, body));
}

/**
 * Bireysel hesabı sil (panel silme çekirdeği). Etkin hak varsa ve onaylanmadıysa 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION.
 * Zaman aşımında `reason` = PANEL_TIMEOUT_REASON ve "sonuç bilinmiyor" metni (çağıran işlem kaydına yazar).
 */
export async function requestPanelAccountDelete(userId: string, acknowledgeSubscription: boolean): Promise<{ deleted: true }> {
  const { status, body } = await postToPanel(
    DELETE_ACCOUNT_PATH,
    { userId, acknowledgeSubscription },
    { timeoutMs: DELETE_ACCOUNT_TIMEOUT_MS, timeoutMessage: DELETE_TIMEOUT_MESSAGE }
  );
  return unwrap(interpretDeleteAccountResponse(status, body));
}
