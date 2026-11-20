import "server-only";

import { HttpError } from "@/lib/api/server";
import {
  CRM_SECRET_HEADER,
  DELETE_ACCOUNT_PATH,
  INDIVIDUAL_PANEL_TIMEOUT_MS,
  STORE_RESYNC_PATH,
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

/** JSON POST, 15 sn zaman aşımı. Ağ hatası / zaman aşımı / yönlendirme → 502 INDIVIDUAL_SERVER_UNREACHABLE. */
async function postToPanel(path: string, payload: unknown): Promise<{ status: number; body: unknown }> {
  const { baseUrl, secret } = panelConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), INDIVIDUAL_PANEL_TIMEOUT_MS);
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
    const kind = err instanceof Error && err.name === "AbortError" ? "timeout" : "network";
    throw new HttpError(502, "INDIVIDUAL_SERVER_UNREACHABLE", undefined, `panel:${kind}`);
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

/** Mağaza aboneliğini Apple / Google'dan yeniden okut (panel yazar). */
export async function requestPanelStoreResync(subscriptionId: string): Promise<StoreResyncResult> {
  const { status, body } = await postToPanel(STORE_RESYNC_PATH, { subscriptionId });
  return unwrap(interpretStoreResyncResponse(status, body));
}

/** Bireysel hesabı sil (panel silme çekirdeği). Etkin hak varsa ve onaylanmadıysa 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION. */
export async function requestPanelAccountDelete(userId: string, acknowledgeSubscription: boolean): Promise<{ deleted: true }> {
  const { status, body } = await postToPanel(DELETE_ACCOUNT_PATH, { userId, acknowledgeSubscription });
  return unwrap(interpretDeleteAccountResponse(status, body));
}
