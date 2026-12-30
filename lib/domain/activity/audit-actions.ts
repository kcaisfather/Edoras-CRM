/**
 * CRM işlem kaydı (crm_audit_logs) eylem ve kayıt türleri — tek kaynak. `lib/server/audit.ts` tipleri buradan alır;
 * Aktivite geçmişi süzgeçleri ve etiketleri (messages/features/activity.tr.json → activityHistory.audit.actions / entities)
 * aynı listeden kurulur. Yeni bir eylem eklenince BURAYA ve mesaj dosyasına eklenir (activity.test.ts eksik etiketi yakalar).
 */
export const AUDIT_ACTIONS = [
  "DEMO_CREATED",
  // Satışla açılan hesap (Edoras kurumu + kurum yöneticisi; aynı işlemde ücretliye geçer).
  "PAID_ACCOUNT_CREATED",
  "INSTITUTION_ENROLLED",
  // Açık demonun bitişi değişti (yalnız ADMIN; uzatma / kısaltma): başlangıç, önceki ve yeni bitiş yazılır.
  "DEMO_END_UPDATED",
  "CONVERTED_TO_PAID",
  "LICENSE_RENEWED",
  // Düzeltme: önceki / yeni bedel, indirim ve başlangıç yazılır.
  "LICENSE_UPDATED",
  "LICENSE_PRICING_UPDATED",
  "CONTACT_UPDATED",
  "BILLING_UPDATED",
  // Edoras panel modülü (ör. Muhasebe) kurumda açıldı / kapandı: modül anahtarı ve yeni durum yazılır.
  "PANEL_MODULE_CHANGED",
  // "Kurum öder" AI Koç koltuk sayısı (Edoras 465) değişti: önceki ve yeni sayı yazılır.
  "SCHOOL_AI_COACH_SEATS_CHANGED",
  // Soru havuzu: onay/red (karar + panele aktarım sonucu) ve onayın geri alınması.
  "QUESTION_DECIDED",
  "QUESTION_APPROVAL_REVOKED",
  // Bekleyen sorunun içeriği elle düzeltildi (22.12): yalnız değişen alan adları yazılır.
  "QUESTION_EDITED",
  // Onaylı sorunun paneldeki konusu elle seçildi (04.12): yeni ve önceki konu kimliği yazılır.
  "QUESTION_TOPIC_SET",
  // Aktarılamayan sorular yeniden denendi (24.12): yalnız sayılar yazılır (aktarılan, kendiliğinden onaylanan, bulunamayan).
  "QUESTION_TRANSFER_RETRIED",
  // Bilgi kartı havuzu: deste onay/red (karar + panele aktarım + çıkarılan kart sayısı) ve onayın geri alınması.
  "FLASHCARD_DECK_DECIDED",
  "FLASHCARD_DECK_APPROVAL_REVOKED",
  // Bireysel (B2C) kampanya kodu (Edoras `campaign_codes`, migration 418): kod, sahip türü ve son gün yazılır;
  // sahibin adı yazılmaz (içerik üreticisi bir kişi olabilir).
  "CAMPAIGN_CODE_CREATED",
  "CAMPAIGN_CODE_DISABLED",
  "CAMPAIGN_CODE_ENABLED",
  // Bireysel → Büyüme: reklam (etiket, kanal, bütçe, durum), günlük sayılar (gün sayısı ve aralığı), karar (durum).
  // Karar metni ve sonucu yazılmaz (serbest metin, crm_growth_decisions'ta).
  "GROWTH_ARM_CREATED",
  "GROWTH_ARM_UPDATED",
  "GROWTH_ARMS_SYNCED",
  "GROWTH_DAYS_SAVED",
  "GROWTH_DECISION_CREATED",
  "GROWTH_DECISION_CLOSED",
  "GROWTH_SNAPSHOT_SAVED",
  // AI Koç web ödemesine iade kaydedildi (Edoras 420 / 485 `individual_refund_web_payment`; iade PayTR'de elle): sipariş
  // numarası + tutar + erişim kapandı mı yazılır; ödeyenin adı / e-postası / telefonu yazılmaz.
  "WEB_PAYMENT_REFUND_MARKED",
  // Bireysel → Kullanıcı ara (G9): mağaza aboneliği panelin bireysel sunucusundan yeniden çekildi (kayıt = abonelik
  // kimliği; ayrıntı yalnız sonuç + durum) / bireysel hesap silindi (kayıt = Edoras kullanıcı kimliği; ayrıntı yalnız
  // etkin hak uyarısı onaylandı mı). Ad, telefon, e-posta YAZILMAZ; arama işlem kaydına yazılmaz.
  "INDIVIDUAL_STORE_RESYNCED",
  "INDIVIDUAL_ACCOUNT_DELETED",
  // Silme çağrısı zaman aşımına uğradı (L1 20.11): panel silmeyi bitirmiş olabilir; ayrıntı yalnız uyarı onayı.
  "INDIVIDUAL_ACCOUNT_DELETE_UNCONFIRMED",
  // AI Koç hediyesi elle (440, 27.11): kayıt = Edoras kullanıcı kimliği; ayrıntı yalnız gün + sonuç / abonelik kimliği.
  // NOT yazılmaz (kişisel olabilir; panelin `individual_gift_events` defterinde).
  "INDIVIDUAL_GIFT_GRANTED",
  "INDIVIDUAL_GIFT_REVOKED",
  // Edoras mesajlaşma (modül açıkken): kurum anahtarı (anahtar + yeni durum) / öğretmenin "Velilerle mesajlaşma"
  // kapsamı (Edoras üyelik kimliği + önceki / yeni kapsam; ad yazılmaz).
  "MESSAGING_SETTING_CHANGED",
  "TEACHER_MESSAGING_SCOPE_CHANGED",
  // Edoras birebir sayım modu (hours | records) kurumda değişti: önceki ve yeni mod yazılır.
  "PRIVATE_LESSON_COUNTING_CHANGED",
  // Edoras kurum yöneticisi hesabı (kayıt türü kurum): yalnız Edoras kullanıcı kimliği (+ yeni aktiflik) yazılır;
  // eski / yeni e-posta ve şifre yazılmaz.
  "EDORAS_ADMIN_EMAIL_CHANGED",
  "EDORAS_ADMIN_PASSWORD_RESET",
  "EDORAS_ADMIN_ACTIVE_CHANGED",
  "PAYMENT_RECORDED",
  "PAYMENT_UPDATED",
  "PAYMENT_DELETED",
  "STAFF_CREATED",
  "STAFF_ROLE_CHANGED",
  "STAFF_DISABLED",
  "STAFF_ENABLED",
  "STAFF_PASSWORD_RESET",
  "INTERNAL_MARKED",
  "INTERNAL_UNMARKED",
  "LEAD_CREATED",
  "LEAD_UPDATED",
  "LEAD_OWNER_CHANGED",
  "LEAD_STATUS_CHANGED",
  // Satış kaydı: tutar, kurum kimliği, hesap yolu (yeni / ücretliye geçiş / kayda alma / mevcut) yazılır; fatura bilgisi yazılmaz.
  "LEAD_SALE_RECORDED",
  "LEAD_DELETED",
  // Birleştirme: silinen adayın kimliği ve taşınan satır sayıları yazılır; ad, telefon, e-posta yazılmaz.
  "LEADS_MERGED",
  "LEAD_LINKED",
  "LEAD_UNLINKED",
  "NOTE_CREATED",
  "NOTE_UPDATED",
  "NOTE_DELETED",
  "TASK_ASSIGNED",
  "TASK_COMPLETED",
  "TASK_REOPENED",
  // "Kaldır" (2026-10-12): elle eklenen açık görev silindi — aday, amaç, vade, atanan / ekleyen kimliği yazılır; not yazılmaz.
  "TASK_REMOVED",
  "RULES_UPDATED",
  "PROSPECT_LIST_CREATED",
  "PROSPECT_LIST_DELETED",
  "PROSPECTS_IMPORTED",
  "PROSPECT_UPDATED",
  "PROSPECT_DELETED",
  "PROSPECT_CONVERTED",
  "PROSPECT_CREATED",
  "LEAD_RETURNED_TO_COLD_LIST",
  "LEADS_IMPORTED",
  // Anketler: e-posta / telefon / yorum yazılmaz; kanal ve bağlı aday / kurum kimliği yeter. Müşterinin (herkese açık
  // sayfadan) yanıtı işlem kaydına yazılmaz — personel işlemi değildir ve kişisel veri taşır.
  "SURVEY_INVITATION_CREATED",
  "SURVEY_INVITATION_SENT",
  "SURVEY_INVITATION_RESENT",
  // Faturalar: tutar, yöntem, durum ve satış referansı yazılır; alıcı e-postası, adres, TC/VKN, unvan yazılmaz.
  "INVOICE_CREATED",
  "INVOICE_ISSUED",
  "INVOICE_FAILED",
  "INVOICE_RETRIED",
  // Maliyetler: hizmet, ay, tutar ve para birimi yazılır; not (serbest metin) yazılmaz.
  "COST_ENTRY_CREATED",
  "COST_ENTRY_UPDATED",
  "COST_ENTRY_DELETED",
  "COST_ENTRIES_IMPORTED",
  "COST_BUDGET_CREATED",
  "COST_BUDGET_UPDATED",
  "COST_BUDGET_DELETED",
  "COST_SETTINGS_UPDATED",
  // Raporlar: abonelik adı, sıklık, saat ve alıcı / bölüm sayısı yazılır; alıcı adresi ve rapor içeriği yazılmaz.
  "REPORT_SUBSCRIPTION_CREATED",
  "REPORT_SUBSCRIPTION_UPDATED",
  "REPORT_SUBSCRIPTION_DELETED",
  "REPORT_SENT",
  // Randevular: tarih, saat, tür ve sonuç yazılır; link, yer ve not (serbest metin / adres) yazılmaz.
  "APPOINTMENT_CREATED",
  "APPOINTMENT_RESCHEDULED",
  "APPOINTMENT_CLOSED",
  // Yenileme taahhüdü: durum ve bitiş günü yazılır; not (serbest metin) yazılmaz.
  "RENEWAL_COMMITMENT_SET",
  "RENEWAL_COMMITMENT_CLEARED",
  // Destek talepleri: numara, durum, öncelik ve değişen alan adları yazılır; talep eden bilgisi (ad, e-posta, telefon),
  // açıklama ve not metni yazılmaz. Destek bağlantısının tokenı yazılmaz.
  "TICKET_CREATED",
  "TICKET_UPDATED",
  "TICKET_STATUS_CHANGED",
  "TICKET_NOTE_ADDED",
  "TICKET_LINK_CREATED",
  "TICKET_LINK_ROTATED",
  // Yönetim (KCA Panel — veri Turso'da): yalnız KCA kimliği, proje kimliği, durum ve değişen alan adları yazılır; görev /
  // toplantı başlığı, not metni, kişi adı, telefon, e-posta yazılmaz (network ve toplantı notu KCA Panel'de kişiye özel).
  "KCA_ACCOUNT_LINKED",
  "KCA_ACCOUNT_UNLINKED",
  "KCA_TASK_CREATED",
  "KCA_TASK_UPDATED",
  "KCA_TASK_DELETED",
  "KCA_TASK_COMMENTED",
  "KCA_TASK_APPROVED",
  "KCA_TASK_CHANGES_REQUESTED",
  "KCA_MEETING_CREATED",
  "KCA_MEETING_UPDATED",
  "KCA_MEETING_DELETED",
  "KCA_MEETING_PROCESSED",
  "KCA_CONTACT_CREATED",
  "KCA_CONTACT_UPDATED",
  "KCA_CONTACT_DELETED",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ENTITY_TYPES = [
  "institution",
  "staff",
  "lead",
  "note",
  "task",
  "rules",
  "prospect_list",
  "prospect",
  "survey_invitation",
  "invoice",
  "cost_entry",
  "cost_budget",
  "cost_settings",
  "license_pricing",
  "report_subscription",
  "appointment",
  "ticket",
  "kca_account",
  "kca_task",
  "kca_meeting",
  "kca_contact",
  "question",
  "flashcard_deck",
  "campaign_code",
  "growth_arm",
  "growth_decision",
  "growth_snapshot",
  "web_payment",
  "store_subscription",
  "individual_account",
] as const;

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

export function isAuditAction(value: unknown): value is AuditAction {
  return typeof value === "string" && (AUDIT_ACTIONS as readonly string[]).includes(value);
}

export function isAuditEntityType(value: unknown): value is AuditEntityType {
  return typeof value === "string" && (AUDIT_ENTITY_TYPES as readonly string[]).includes(value);
}
