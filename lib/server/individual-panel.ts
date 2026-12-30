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
  interpretPanelJsonResponse,
  interpretStoreResyncResponse,
  normalizeIndividualUrl,
  type PanelCallError,
  type PanelCallOutcome,
  type StoreResyncResult,
} from "@/lib/domain/individual/panel-actions";
import { AI_COST_PATH, AI_COST_TIMEOUT_MS, parseAiCostReport, type AiCostReport } from "@/lib/domain/individual/ai-cost";
import type { DayRange } from "@/lib/domain/individual/channel-report";
import { AD_STATS_PATH, AD_STATS_TIMEOUT_MS, parseAdStats, type AdStats } from "@/lib/domain/individual/growth-sync";
import {
  STORE_DOWNLOADS_PATH,
  STORE_DOWNLOADS_TIMEOUT_MS,
  parseStoreDownloads,
  type StoreDownloads,
} from "@/lib/domain/individual/store-downloads";
import {
  SCHOOL_MERGE_PATH,
  SCHOOL_REPORT_PDF_PATH,
  SCHOOL_REPORTS_PATH,
  SCHOOL_REPORTS_TIMEOUT_MS,
  parseSchoolReportList,
  schoolReportFileNameFrom,
  type SchoolMergeInput,
  type SchoolReportList,
} from "@/lib/domain/individual/school-reports";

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

// ── Yapay zekâ maliyeti (görev 96) ────────────────────────────────────────────────────────────

/** Seçili ayın kişi başı yapay zekâ maliyeti. Panelde 431 yoksa 503 CONFIG_MISSING. */
export async function requestPanelAiCost(month: string): Promise<AiCostReport> {
  const { status, body } = await postToPanel(AI_COST_PATH, { month }, { timeoutMs: AI_COST_TIMEOUT_MS });
  return unwrap(interpretPanelJsonResponse(status, body, parseAiCostReport, "ai-cost"));
}

// ── Mağaza indirmeleri (günlük rapor, 28.12) ───────────────────────────────────────────────────

export async function requestPanelStoreDownloads(range: DayRange): Promise<StoreDownloads> {
  const { status, body } = await postToPanel(STORE_DOWNLOADS_PATH, range, { timeoutMs: STORE_DOWNLOADS_TIMEOUT_MS });
  return unwrap(interpretPanelJsonResponse(status, body, parseStoreDownloads, "store-downloads"));
}

// ── Reklam sayıları (Büyüme, 30.12) ───────────────────────────────────────────────────────────

/** Meta ve Google reklamları: gün gün harcama, bütçe, bağlantı etiketleri. Bir ağ okunamasa da öbürü gelir. */
export async function requestPanelAdStats(range: DayRange): Promise<AdStats> {
  const { status, body } = await postToPanel(AD_STATS_PATH, range, { timeoutMs: AD_STATS_TIMEOUT_MS });
  return unwrap(interpretPanelJsonResponse(status, body, parseAdStats, "ad-stats"));
}

// ── Okul raporları (görev 127) ─────────────────────────────────────────────────────────────────

/** Türkiye geneli denemenin kurum/okul grupları. Sıralar yayınlanmadıysa 409 (panel metniyle). */
export async function requestPanelSchoolReports(examId?: string): Promise<SchoolReportList> {
  const { status, body } = await postToPanel(SCHOOL_REPORTS_PATH, examId ? { examId } : {}, { timeoutMs: SCHOOL_REPORTS_TIMEOUT_MS });
  return unwrap(interpretPanelJsonResponse(status, body, parseSchoolReportList, "school-reports"));
}

/** İki okul adı grubunu birleştir ya da birleştirmeyi geri al (`staff` panelde kayda yazılır). */
export async function requestPanelSchoolMerge(input: SchoolMergeInput, staff: string | null): Promise<{ done: true }> {
  const { status, body } = await postToPanel(SCHOOL_MERGE_PATH, { ...input, staff }, { timeoutMs: SCHOOL_REPORTS_TIMEOUT_MS });
  return unwrap(
    interpretPanelJsonResponse(
      status,
      body,
      (b) => (b && typeof b === "object" && ("merged" in b || "unmerged" in b) ? { done: true as const } : null),
      "school-merge"
    )
  );
}

/** Bir kurum/okulun raporu: PDF baytları + dosya adı. Hata gövdesi JSON'dur, ortak eşlemeden geçer. */
export async function requestPanelSchoolReportPdf(groupKey: string, examId?: string): Promise<{ pdf: ArrayBuffer; fileName: string }> {
  const { baseUrl, secret } = panelConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCHOOL_REPORTS_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}${SCHOOL_REPORT_PDF_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", [CRM_SECRET_HEADER]: secret },
      body: JSON.stringify(examId ? { groupKey, examId } : { groupKey }),
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (res.status === 200 && (res.headers.get("content-type") ?? "").startsWith("application/pdf")) {
      return { pdf: await res.arrayBuffer(), fileName: schoolReportFileNameFrom(res.headers.get("content-disposition")) };
    }
    const body: unknown = await res.json().catch(() => null);
    const outcome = interpretPanelJsonResponse<never>(res.status === 200 ? 502 : res.status, body, () => null, "school-pdf");
    throw toHttpError(outcome.ok ? { status: 500, code: "INTERNAL", message: null, reason: "panel:school-pdf:unexpected" } : outcome.error);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const timedOut = err instanceof Error && err.name === "AbortError";
    throw new HttpError(502, "INDIVIDUAL_SERVER_UNREACHABLE", undefined, timedOut ? PANEL_TIMEOUT_REASON : "panel:network");
  } finally {
    clearTimeout(timer);
  }
}
