/**
 * Sunucunun döndürdüğü hata kodları ({ error: { code, fields? } }). Ekrandaki metin
 * messages/tr.json → errors.codes.<KOD>. Ham veritabanı mesajı istemciye hiç gönderilmez.
 */
export const API_ERROR_CODES = [
  "UNAUTHORIZED",
  "NOT_STAFF",
  "FORBIDDEN",
  "VALIDATION",
  "NOT_FOUND",
  "CONFIG_MISSING",
  "INTERNAL",
  "EMAIL_TAKEN",
  "INSTITUTION_NAME_TAKEN",
  "ALREADY_ENROLLED",
  "NOT_ENROLLED",
  "ALREADY_PAID",
  "NOT_PAID",
  "NOT_DEMO",
  "BILLING_REQUIRED",
  "CONTACT_INVALID",
  "TAX_ID_INVALID",
  "LICENSE_REQUIRED",
  "LICENSE_INVALID",
  "LICENSE_OVERLAP",
  "LIST_PRICE_MISSING",
  "SALE_INVOICED",
  "DEMO_INVALID",
  "HAS_FINANCIAL_RECORDS",
  "STAFF_EXISTS",
  "SELF_CHANGE",
  "LAST_ADMIN",
  "LEAD_IDENTITY_REQUIRED",
  "LEAD_ALREADY_LINKED",
  "LEAD_INSTITUTION_TAKEN",
  "LEAD_NOT_LINKED",
  "OFFER_AMOUNT_REQUIRED",
  "SALE_AMOUNT_REQUIRED",
  "SALE_ACCOUNT_REQUIRED",
  "NOTE_NOT_OWNER",
  "TASK_NOT_FOUND",
  "TASK_ALREADY_DONE",
  "TASK_NOT_DONE",
  "TASK_NOT_ASSIGNEE",
  "TASK_NOT_COMPLETER",
  "TASK_ASSIGNEE_INVALID",
  "TASK_PAST_DUE",
  "TASK_DUPLICATE",
  "TASK_NO_LEAD",
  "TASK_NOT_REMOVER",
  "LEAD_MERGE_BOTH_LINKED",
  "TICKET_ASSIGNEE_INVALID",
  "APPOINTMENT_PAST",
  "APPOINTMENT_CLOSED",
  "APPOINTMENT_ASSIGNEE_INVALID",
  "PAYLOAD_TOO_LARGE",
  "PROSPECT_ALREADY_MOVED",
  "PROSPECT_DUPLICATE",
  "LEAD_IS_CUSTOMER",
  "SURVEY_EXPIRED",
  "SURVEY_ANSWERED",
  "SURVEY_NO_CONTACT",
  "MAIL_NOT_CONFIGURED",
  "MAIL_SEND_FAILED",
  "PROVIDER_NOT_CONFIGURED",
  "INVOICE_NOT_RETRYABLE",
  "INVOICE_PDF_NOT_READY",
  "PROVIDER_ERROR",
  "BILLING_PROFILE_INCOMPLETE",
  "RATE_LIMITED",
  "COST_BUDGET_EXISTS",
  "REPORT_RECIPIENT_INVALID",
  // Edoras kurum yöneticisi hesapları (lib/server/edoras.ts → updateEdorasAdminEmail / setEdorasAdminActive).
  "EDORAS_LOGIN_NOT_EMAIL",
  "EDORAS_SUPER_ADMIN",
  "EDORAS_LAST_ADMIN",
  // Mesajlaşma ayarı / öğretmen yetkisi yazılırken kurumda `messaging` panel modülü kapalı (lib/server/edoras.ts).
  "EDORAS_MODULE_DISABLED",
  // Yönetim (KCA Panel, lib/server/kca.ts): hesap bağı, Edoras kapsamı, KCA Panel yetkileri, Turso erişimi.
  "KCA_NOT_LINKED",
  "KCA_LOGIN_FAILED",
  "KCA_LOGIN_LOCKED",
  "KCA_SCOPE_MISSING",
  "KCA_FORBIDDEN",
  "KCA_NOT_OWNER",
  "KCA_ASSIGNEE_INVALID",
  "KCA_TASK_NOT_REVIEW",
  "KCA_UNAVAILABLE",
  // Denetim 10.12: D12 gerçek kurumda açılmayan modül; D2 sayım modu — ayar bu arada değişti / mobil derleme eski.
  "EDORAS_MODULE_SHOWCASE_ONLY",
  "EDORAS_SETTING_CHANGED",
  "EDORAS_MOBILE_TOO_OLD",
  // Bilgi kartı destesi: onayda çıkarılan kartlar sonrası en az 4 kart kalmalı.
  "TOO_FEW_CARDS",
  // Bireysel (B2C) kampanya kodu: aynı kod Edoras `campaign_codes`'ta var (kapalı kodlar dahil; migration 418 unique).
  "CAMPAIGN_CODE_TAKEN",
  // Bireysel → Büyüme: aynı etiketle başka reklam var (crm_growth_arms.tag tekil).
  "GROWTH_TAG_TAKEN",
  // Bireysel → Kullanıcı ara (G9): panelin bireysel sunucusuna yapılan çağrı (lib/domain/individual/panel-actions.ts).
  // Panelin Türkçe metni `fields.message` ile gelir. Sunucu kurulmamışsa CONFIG_MISSING.
  "INDIVIDUAL_SERVER_UNREACHABLE",
  "INDIVIDUAL_PANEL_ERROR",
  "INDIVIDUAL_ACTIVE_SUBSCRIPTION",
  "INDIVIDUAL_NOT_DELETABLE",
  // "Kurum öder" AI Koç (Edoras 448, DO7): `ai_coach_school` modülü yalnız YKS okulunda açılır (lib/server/edoras.ts).
  "AI_COACH_SCHOOL_NOT_YKS",
  // Onaylı sorunun konusu (lib/server/question-pool.ts → setQuestionTopic, 04.12).
  "QUESTION_DUPLICATE",
  "QUESTION_NOT_IN_PANEL",
  "QUESTION_TOPIC_YKS_ONLY",
  "QUESTION_TOPIC_INVALID",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && (API_ERROR_CODES as readonly string[]).includes(value);
}

/** { error: { code, fields } } — `fields`: alan adı → Türkçe doğrulama mesajı (VALIDATION). */
export interface ApiErrorBody {
  error: { code: ApiErrorCode; fields?: Record<string, string> };
}
