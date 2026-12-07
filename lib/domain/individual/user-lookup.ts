/**
 * Bireysel → Kullanıcı ara (G9, CG1–CG4 20.11). Saf, framework'süz; tarayıcıda da çalışır. Veri Edoras'ta (okuma
 * lib/server/edoras.ts, akış lib/server/individual-users.ts); iki düğme panelin bireysel sunucusunu çağırır
 * (lib/server/individual-panel.ts, yanıt yorumu ./panel-actions.ts).
 *
 * Kararlar (G9 grill, 20.11):
 *   • CG1: tek kutu, telefon YA DA e-posta, yalnız TAM eşleşme. Telefon yalnız TR cep (`0532 123 45 67`, `5321234567`,
 *     `+90 532…`, `90532…` → `05XXXXXXXXX`); e-posta kırpılır + küçük harf. Ad / parça araması YOK, liste YOK.
 *   • CG2: bulunabilen hesap = bireysel kurumda öğrenci satırı VAR ya da AI Koç hakkı (`individual_subscriptions`, user_id
 *     ya da claimed_user_id) ya da web ödemesi (`individual_web_payments.user_id`) var. Kapsam dışı / yok → aynı nötr
 *     metin (okul hesabının varlığı sızmaz). AI Koç alan kurum öğrencisinde kart yalnız kurum ADI + hak / ödeme gösterir.
 *   • CG4: yalnız bireysel hesap silinir. Onay: telefonun SON 4 HANESİ (telefon yoksa e-postanın tamamı); sunucu yeniden
 *     denetler.
 *
 * ⚠️ Panel kopyaları (panelde değişirse burası da değişir):
 *   - `normalizeTrMobile` ↔ panel `lib/individual-signup.ts` normalizeMobilePhone; `phoneLookupVariants` ↔ aynı dosya.
 *   - `phoneLoginEmail` / `phoneFromLoginEmail` ↔ panel `lib/login-identifier.ts` (`<10 hane>@edoras.com`).
 *   - `effectiveSubscriptionStatus` ↔ panel `lib/individual-billing.ts` (web / hediye süreye göre biter; mağaza satırı
 *     yalnız bayatsa — `STORE_STALE_ACCESS_DAYS` / `STORE_STALE_SYNC_DAYS` + `storeRowIsStale`).
 *   - `AI_COACH_GIFT_PRODUCT_ID` ↔ panel `lib/individual-billing.ts`.
 *   - Silme engeli ↔ panel `lib/individual-crm-support.ts` crmDeleteRefusal + `CRM_DELETE_MESSAGES` (metinler aynı).
 */
import { PHONE_LOGIN_EMAIL_DOMAIN, isReservedLoginDomain } from "@/lib/domain/institutions/edoras-accounts";
import { isHeardFrom, isReferralSource, type HeardFrom } from "./campaign-codes";
import { USER_GIFT_EVENT_LIMIT, buildUserGiftEvents, giftGrantBlock, type UserGiftEvent, type UserGiftEventRow } from "./gifts";
import { LIVE_STORE_STATUSES, STORE_PLATFORMS, STORE_STATUSES, storeProductLabel, type StoreStatus } from "./store-subscriptions";
import { webPaymentProductLabel, webPaymentState, type WebPaymentState } from "./web-payments";

export const USER_LOOKUP_MESSAGES = {
  invalidQuery: "Cep telefonu (05xx…) ya da e-posta yaz.",
  notFound: "Bu bilgiyle bireysel hesap ya da AI Koç alımı bulunamadı.",
  confirmMismatch: "Onay bilgisi eşleşmedi.",
} as const;

// ---------------------------------------------------------------------------------------------------------------------
// Arama kutusu (CG1)
// ---------------------------------------------------------------------------------------------------------------------

export type UserLookupQuery = { kind: "phone"; phone: string } | { kind: "email"; email: string };

/** Kutunun en uzun girdisi (e-posta üst sınırı). */
export const USER_LOOKUP_MAX_LENGTH = 254;

/** Panel `normalizeMobilePhone`: TR cep → `05XXXXXXXXX`; değilse null. */
export function normalizeTrMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const local = /^90\d{10}$/.test(digits) ? `0${digits.slice(2)}` : /^5\d{9}$/.test(digits) ? `0${digits}` : digits;
  return /^05\d{9}$/.test(local) ? local : null;
}

/** Profilde telefonun bulunabileceği yazımlar: kanonik `05…` ve eski 10 hane (panel `phoneLookupVariants`). */
export function phoneLookupVariants(phone: string): string[] {
  return [phone, phone.slice(1)];
}

/** Telefonla girişin yapay adresi: `05321234567` → `5321234567@edoras.com`. */
export function phoneLoginEmail(phone: string): string {
  return `${phone.slice(1)}@${PHONE_LOGIN_EMAIL_DOMAIN}`;
}

const LOGIN_EMAIL_PATTERN = new RegExp(`^(5\\d{9})@${PHONE_LOGIN_EMAIL_DOMAIN.replace(/\./g, "\\.")}$`);

/** Yapay giriş adresinden telefon (`5321234567@edoras.com` → `05321234567`); değilse null. */
export function phoneFromLoginEmail(email: string): string | null {
  const m = LOGIN_EMAIL_PATTERN.exec(email.trim().toLowerCase());
  return m ? `0${m[1]}` : null;
}

/** Telefonun dışında harf olmayan karakterler (boşluk, +, tire, parantez, nokta). Harf varsa ad araması sayılır → RET. */
const PHONE_CHARS = /^[\d\s+()\-.]+$/;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Kutudaki yazı → arama. `@` varsa e-posta (kırpılır, küçük harf); yapay telefon adresi (`5…@edoras.com`) telefon
 * aramasına döner (bu hesapların profilinde adres yazılı değildir). Yoksa yalnız TR cep. Başka her şey null (uç 400).
 */
export function parseUserLookupQuery(raw: unknown): UserLookupQuery | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > USER_LOOKUP_MAX_LENGTH) return null;
  if (text.includes("@")) {
    const email = text.toLowerCase();
    if (!EMAIL_SHAPE.test(email)) return null;
    const phone = phoneFromLoginEmail(email);
    return phone ? { kind: "phone", phone } : { kind: "email", email };
  }
  if (!PHONE_CHARS.test(text)) return null;
  const phone = normalizeTrMobile(text);
  return phone ? { kind: "phone", phone } : null;
}

/**
 * E-posta araması harf DUYARSIZ tam eşleşme (L9, grill HK15 20.11): `profiles.email` kayıttaki gibi büyük harf taşıyabilir
 * ("Ayse@Gmail.com"). PostgREST `ilike` deseninde `%` `_` `\` kaçırılır; `*` de joker sayıldığı (PostgREST `*` → `%`) ve
 * kaçırılamadığı için `*` içeren adres harf duyarlı `eq` ile aranır (joker araması hiç oluşmaz).
 */
export function emailLookupFilter(email: string): { op: "ilike"; value: string } | { op: "eq"; value: string } {
  if (email.includes("*")) return { op: "eq", value: email };
  return { op: "ilike", value: email.replace(/[\\%_]/g, (c) => `\\${c}`) };
}

// ---------------------------------------------------------------------------------------------------------------------
// İletişim bilgisi (kart + silme onayı)
// ---------------------------------------------------------------------------------------------------------------------

/** Gösterilecek e-posta: boş ya da giriş için uydurulmuş adres (`@edoras.com`, `@internal.local`) → null ("E-posta yok"). */
export function displayEmail(email: string | null | undefined): string | null {
  const value = email?.trim().toLowerCase();
  if (!value || isReservedLoginDomain(value)) return null;
  return value;
}

/**
 * Hesabın telefonu: profildeki numara (kanonik biçime) → yoksa telefonla girişin yapay adresi. Profildeki numara TR cep
 * biçiminde değilse olduğu gibi gösterilir.
 */
export function accountPhone(profilePhone: string | null | undefined, loginEmails: readonly (string | null | undefined)[]): string | null {
  const raw = profilePhone?.trim();
  if (raw) return normalizeTrMobile(raw) ?? raw;
  for (const email of loginEmails) {
    const phone = email ? phoneFromLoginEmail(email) : null;
    if (phone) return phone;
  }
  return null;
}

/** Hesabın iletişim bilgisi: profil, yoksa giriş hesabı (Auth) adresi. */
export function accountContact(
  profile: { phone: string | null; email: string | null },
  authEmail: string | null | undefined
): { phone: string | null; email: string | null } {
  return {
    phone: accountPhone(profile.phone, [profile.email, authEmail]),
    email: displayEmail(profile.email) ?? displayEmail(authEmail),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Kapsam (CG2) + hesap türü
// ---------------------------------------------------------------------------------------------------------------------

/** Edoras `students` satırı (yalnız yer). */
export interface StudentPlacementRow {
  id: string;
  user_id: string | null;
  institution_id: string | null;
}

/** Edoras `institution_users` satırı (yer + rol + aktiflik — pasif öğrenci üyeliği silmeyi engellemez, L10). */
export interface MembershipRow {
  user_id: string | null;
  institution_id: string | null;
  role: string | null;
  is_active?: boolean | null;
  deleted_at?: string | null;
}

export interface InstitutionRef {
  name: string;
  isIndividual: boolean;
}

/** Bir hesabın kapsam + silme kararına giren olguları (sunucu toplu okur, hesap başına süzer). */
export interface AccountFacts {
  students: readonly StudentPlacementRow[];
  memberships: readonly MembershipRow[];
  institutions: ReadonlyMap<string, InstitutionRef>;
  /** `individual_subscriptions` satırı var (user_id ya da claimed_user_id). */
  hasSubscription: boolean;
  /** `individual_web_payments` satırı var (user_id). */
  hasWebPayment: boolean;
}

function isIndividualInstitution(id: string | null, institutions: ReadonlyMap<string, InstitutionRef>): boolean {
  return id !== null && institutions.get(id)?.isIndividual === true;
}

/** Bireysel kurumdaki öğrenci satırları (birden çoksa ilki kayıt kartında kullanılır). */
export function individualStudents(facts: Pick<AccountFacts, "students" | "institutions">): StudentPlacementRow[] {
  return facts.students.filter((s) => isIndividualInstitution(s.institution_id, facts.institutions));
}

/** CG2: bireysel öğrenci satırı ya da AI Koç hakkı ya da web ödemesi olan hesap aranabilir. */
export function isInLookupScope(facts: AccountFacts): boolean {
  return individualStudents(facts).length > 0 || facts.hasSubscription || facts.hasWebPayment;
}

/** Toplu okunan olgulardan tek hesabınkiler. */
export function factsForUser(
  userId: string,
  all: {
    students: readonly StudentPlacementRow[];
    memberships: readonly MembershipRow[];
    institutions: ReadonlyMap<string, InstitutionRef>;
    subscriptionUserIds: ReadonlySet<string>;
    webPaymentUserIds: ReadonlySet<string>;
  }
): AccountFacts {
  return {
    students: all.students.filter((s) => s.user_id === userId),
    memberships: all.memberships.filter((m) => m.user_id === userId),
    institutions: all.institutions,
    hasSubscription: all.subscriptionUserIds.has(userId),
    hasWebPayment: all.webPaymentUserIds.has(userId),
  };
}

/**
 * Kartta gösterilen hesap türü: kurumda (bireysel olmayan) öğrenci satırı varsa "Kurum öğrencisi · <kurum adları>"
 * (okul verisi gösterilmez, yalnız ad); yalnız bireysel satır varsa "Bireysel"; öğrenci satırı yoksa "Öğrenci kaydı yok".
 */
export type AccountKind = { kind: "individual" } | { kind: "school"; institutionNames: string[] } | { kind: "none" };

export function accountKind(facts: Pick<AccountFacts, "students" | "institutions">): AccountKind {
  const school = facts.students.filter((s) => !isIndividualInstitution(s.institution_id, facts.institutions));
  if (school.length > 0) {
    const names = new Set<string>();
    for (const s of school) {
      const name = s.institution_id ? facts.institutions.get(s.institution_id)?.name?.trim() : undefined;
      if (name) names.add(name);
    }
    return { kind: "school", institutionNames: [...names] };
  }
  return facts.students.length > 0 ? { kind: "individual" } : { kind: "none" };
}

// ---------------------------------------------------------------------------------------------------------------------
// Silme (CG4)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Silme engeli:
 *   • `staff_account` — yönetici / öğretmen üyeliği ya da süper yönetici (panel: öğretmen SİLİNMEZ).
 *   • `school_record` — bireysel OLMAYAN kurumda öğrenci satırı ya da üyelik (veli dahil): kurum verisi kurumun.
 *   • `not_individual` — bireysel kurumda öğrenci satırı yok (yalnız AI Koç alımıyla bulunan hesap).
 * Bireysel kayıt kendi kurumunda `institution_users` (rol `student`) satırı da yazar; o satır engel DEĞİLDİR. Okuldan
 * "Bireysel devam et" (panel 406) ile ayrılan öğrencinin okuldaki PASİF öğrenci üyeliği de engel değildir (panel grill
 * HK2 20.11 — okuldaki öğrenci kaydı hesaptan çözülmüş, kurum verisi okulda kalır); personel rolü pasif olsa da engeller.
 * Panel `lib/individual-crm-support.ts` `blockingMembershipCount` ile AYNI kural.
 */
export const DELETE_BLOCKS = ["staff_account", "school_record", "not_individual"] as const;
export type DeleteBlock = (typeof DELETE_BLOCKS)[number];

const STAFF_ROLES = ["admin", "teacher"];

function isPassiveStudentMembership(m: MembershipRow): boolean {
  return m.role === "student" && (m.is_active === false || Boolean(m.deleted_at));
}

export function deleteBlock(facts: Pick<AccountFacts, "students" | "memberships" | "institutions">, isSuperAdmin: boolean): DeleteBlock | null {
  if (isSuperAdmin || facts.memberships.some((m) => STAFF_ROLES.includes(m.role ?? ""))) return "staff_account";
  const schoolStudent = facts.students.some((s) => !isIndividualInstitution(s.institution_id, facts.institutions));
  const schoolMembership = facts.memberships.some(
    (m) => !isIndividualInstitution(m.institution_id, facts.institutions) && !isPassiveStudentMembership(m)
  );
  if (schoolStudent || schoolMembership) return "school_record";
  if (individualStudents(facts).length === 0) return "not_individual";
  return null;
}

/** Sunucunun ön denetim reddinde döndürdüğü metin (panel `CRM_DELETE_MESSAGES` ile aynı). */
export const DELETE_BLOCK_MESSAGES: Record<DeleteBlock, string> = {
  staff_account: "Bu bir personel hesabı; CRM'den silinemez.",
  school_record: "Hesabın bir kurumda kaydı var. Silme isteğini kurum yönetir; CRM'den silinemez.",
  not_individual: "Bu hesap bireysel hesap değil; CRM'den silinemez.",
};

/**
 * Onayda ne yazılır: telefonun son 4 hanesi; telefon yoksa e-postanın tamamı; ikisi de yoksa (giriş için uydurulmuş
 * adresle açılmış eski hesap) hesap kimliğinin ilk 8 karakteri (kartta gösterilir).
 */
export type DeleteConfirmKind = "phone_last4" | "email" | "account_id";

export function deleteConfirmKind(contact: { phone: string | null; email: string | null }): DeleteConfirmKind {
  if ((contact.phone ?? "").replace(/\D/g, "").length >= 4) return "phone_last4";
  if (contact.email) return "email";
  return "account_id";
}

/** Hesap kimliğinin onayda yazılan kısmı. */
export function accountIdConfirmText(userId: string): string {
  return userId.slice(0, 8).toLowerCase();
}

/** Yazılan onay hesabınkiyle eşleşiyor mu (sunucu silmeden önce DB'deki bilgiyle yeniden çağırır). */
export function deleteConfirmationMatches(
  contact: { phone: string | null; email: string | null },
  userId: string,
  typed: unknown
): boolean {
  if (typeof typed !== "string") return false;
  const kind = deleteConfirmKind(contact);
  if (kind === "phone_last4") {
    const digits = typed.replace(/\D/g, "");
    return digits.length === 4 && (contact.phone ?? "").replace(/\D/g, "").endsWith(digits);
  }
  const value = typed.trim().toLowerCase();
  if (kind === "email") return value.length > 0 && value === contact.email;
  return value === accountIdConfirmText(userId);
}

// ---------------------------------------------------------------------------------------------------------------------
// AI Koç hakları (`individual_subscriptions`; 403 + 420 platformları + 421 sütunları)
// ---------------------------------------------------------------------------------------------------------------------

/** 403 ios/android + 420 web (tek seferlik dönem) / gift (hediye). */
export const SUBSCRIPTION_PLATFORMS = ["ios", "android", "web", "gift"] as const;
export type SubscriptionPlatform = (typeof SUBSCRIPTION_PLATFORMS)[number];

/** Panel `AI_COACH_GIFT_PRODUCT_ID`. */
export const AI_COACH_GIFT_PRODUCT_ID = "edoras_ai_koc_hediye";

export function subscriptionProductLabel(productId: string): string {
  return productId === AI_COACH_GIFT_PRODUCT_ID ? "AI Koç · hediye" : storeProductLabel(productId);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Panel `STORE_STALE_ACCESS_DAYS` (M3, grill HK9): dönem sonundan bu kadar gün sonra hâlâ etkin görünen mağaza satırı… */
export const STORE_STALE_ACCESS_DAYS = 7;
/** …panel `STORE_STALE_SYNC_DAYS` (HK11): …ve bu kadar gündür mağazadan okunmamışsa okumada biter. */
export const STORE_STALE_SYNC_DAYS = 3;

/** Panel `storeRowIsStale`: mağaza satırına güvenlik ağı uygulanır mı (dönem sonu yoksa hayır; okunma anı yoksa bayat). */
export function storeRowIsStale(
  row: { current_period_end: string | null; store_synced_at?: string | null },
  now: Date
): boolean {
  const end = row.current_period_end ? Date.parse(row.current_period_end) : Number.NaN;
  if (!Number.isFinite(end) || end + STORE_STALE_ACCESS_DAYS * DAY_MS > now.getTime()) return false;
  const synced = row.store_synced_at ? Date.parse(row.store_synced_at) : Number.NaN;
  return !Number.isFinite(synced) || synced <= now.getTime() - STORE_STALE_SYNC_DAYS * DAY_MS;
}

/**
 * Panel `effectiveSubscriptionStatus`: web / hediye dönemi `current_period_end` geçince "Bitti" sayılır; mağaza satırı
 * yalnız bayatsa (bildirim + gece işi kaçırdı — öğrenci panelde de erişemez).
 */
export function effectiveSubscriptionStatus(
  row: { platform: string; status: StoreStatus; current_period_end: string | null; store_synced_at?: string | null },
  now: Date
): StoreStatus {
  if (!(LIVE_STORE_STATUSES as readonly string[]).includes(row.status)) return row.status;
  if (row.platform !== "web" && row.platform !== "gift") return storeRowIsStale(row, now) ? "expired" : row.status;
  const end = row.current_period_end ? Date.parse(row.current_period_end) : Number.NaN;
  return Number.isFinite(end) && end > now.getTime() ? "active" : "expired";
}

/** Edoras `individual_subscriptions` satırı; 421 sütunları (son dört) 421 uygulanmadan okunmaz → alan yok. */
export interface UserSubscriptionRow {
  id: string;
  user_id: string | null;
  platform: string;
  product_id: string;
  status: string;
  current_period_end: string | null;
  created_at: string;
  updated_at: string;
  claimed_user_id?: string | null;
  auto_renew?: boolean | null;
  environment?: string | null;
  store_synced_at?: string | null;
}

export interface UserSubscription {
  id: string;
  platform: SubscriptionPlatform;
  productId: string;
  productLabel: string;
  /** Bugünkü durum (web / hediye süresi geçmişse "expired"). */
  status: StoreStatus;
  periodEnd: string | null;
  /** false = yalnız `claimed_user_id` eşleşti: çift abonelik, hesaba BAĞLANAMADI. */
  bound: boolean;
  /** App Store / Google Play satırı → "Mağazadan yeniden çek". */
  canResync: boolean;
  createdAt: string;
  updatedAt: string;
  /** 421: otomatik yenileme (false = iptal edildi, dönem sonunda biter; null = bilinmiyor). 421 yoksa alan yok. */
  autoRenew?: boolean | null;
  /** 421: deneme ortamı (Apple sandbox / Google lisans testi). 421 yoksa alan yok. */
  sandbox?: boolean;
  /** 421: durumun mağazadan son okunduğu an. 421 yoksa alan yok. */
  syncedAt?: string | null;
}

function isSubscriptionPlatform(value: string): value is SubscriptionPlatform {
  return (SUBSCRIPTION_PLATFORMS as readonly string[]).includes(value);
}

function isStoreStatus(value: string): value is StoreStatus {
  return (STORE_STATUSES as readonly string[]).includes(value);
}

function isLive(status: StoreStatus): boolean {
  return (LIVE_STORE_STATUSES as readonly string[]).includes(status);
}

/**
 * Hesabın AI Koç hakları: önce erişim verenler, sonra son güncellenen. Kısıt dışı (bilinmeyen platform / durum) satır
 * atılır. `storeColumns`: 421 sütunları okunabildi mi (okunamadıysa ilgili alanlar hiç yazılmaz → ekranda sütun gizli).
 */
export function buildUserSubscriptions(
  rows: readonly UserSubscriptionRow[],
  userId: string,
  storeColumns: boolean,
  now: Date
): UserSubscription[] {
  const out: UserSubscription[] = [];
  for (const row of rows) {
    if (!isSubscriptionPlatform(row.platform) || !isStoreStatus(row.status)) continue;
    const item: UserSubscription = {
      id: row.id,
      platform: row.platform,
      productId: row.product_id,
      productLabel: subscriptionProductLabel(row.product_id),
      status: effectiveSubscriptionStatus(
        {
          platform: row.platform,
          status: row.status,
          current_period_end: row.current_period_end,
          store_synced_at: storeColumns ? row.store_synced_at ?? null : null,
        },
        now
      ),
      periodEnd: row.current_period_end,
      bound: row.user_id === userId,
      canResync: (STORE_PLATFORMS as readonly string[]).includes(row.platform),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
    if (storeColumns) {
      item.autoRenew = row.auto_renew ?? null;
      item.sandbox = row.environment === "sandbox";
      item.syncedAt = row.store_synced_at ?? null;
    }
    out.push(item);
  }
  return out.sort((a, b) => {
    const live = Number(isLive(b.status)) - Number(isLive(a.status));
    if (live !== 0) return live;
    const diff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    return Number.isFinite(diff) && diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Web ödemeleri (`individual_web_payments`, 420; devir sütunu 421)
// ---------------------------------------------------------------------------------------------------------------------

/** Kartta en çok bu kadar web ödemesi (en yeni üstte). */
export const USER_WEB_PAYMENT_LIMIT = 20;

/** Edoras `individual_web_payments` satırı (kartta kullanılan sütunlar; `takeover_at` 421 — yoksa alan yok). */
export interface UserWebPaymentRow {
  provider_order_id: string;
  product_id: string;
  months: number;
  amount_kurus: number;
  status: string;
  settle_outcome: string | null;
  period_end: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  created_at: string;
  takeover_at?: string | null;
  /** 485 (KI1): iade edildiği kaydedilen toplam, kuruş; yoksa alan yok. */
  refunded_kurus?: number | null;
}

/** Ödenmiş / iade satırlarında Web ödemeleri ekranının durumu; ödenmemişler "Tamamlanmadı" / "Başarısız". */
export type UserWebPaymentState = WebPaymentState | "pending" | "failed";

export interface UserWebPayment {
  orderId: string;
  createdAt: string;
  paidAt: string | null;
  productId: string;
  productLabel: string;
  amountKurus: number;
  state: UserWebPaymentState;
  periodEnd: string | null;
  refundedAt: string | null;
  refundedKurus: number | null;
}

/** Satırlar → kart listesi, en yeni üstte (oluşturma anı). Bilinmeyen durumdaki satır atılır. */
export function buildUserWebPayments(rows: readonly UserWebPaymentRow[]): UserWebPayment[] {
  const out: UserWebPayment[] = [];
  for (const row of rows) {
    let state: UserWebPaymentState;
    if (row.status === "paid" || row.status === "refunded") state = webPaymentState(row.status, row.settle_outcome, row.takeover_at ?? null);
    else if (row.status === "pending" || row.status === "failed") state = row.status;
    else continue;
    out.push({
      orderId: row.provider_order_id,
      createdAt: row.created_at,
      paidAt: row.paid_at,
      productId: row.product_id,
      productLabel: webPaymentProductLabel(row.months),
      amountKurus: row.amount_kurus,
      state,
      periodEnd: row.period_end,
      refundedAt: row.refunded_at,
      refundedKurus: row.refunded_kurus ?? null,
    });
  }
  return out.sort((a, b) => {
    const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    return Number.isFinite(diff) && diff !== 0 ? diff : a.orderId.localeCompare(b.orderId);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Bireysel kayıt (yalnız bireysel kurumdaki öğrenci satırı)
// ---------------------------------------------------------------------------------------------------------------------

/** Getiren (412/418 `student_referrals`): kampanya kodu, kurum (sınıf) kodu ya da öğretmen daveti. */
export type UserReferral =
  | { source: "campaign"; code: string | null; name: string | null }
  | { source: "institution"; name: string | null }
  | { source: "tutor"; name: string | null };

/** Edoras `student_referrals` satırı; 418 sütunları (`institution_id`, `campaign_code_id`) yoksa alan yok. */
export interface ReferralRow {
  source: string;
  tutor_institution_id: string | null;
  institution_id?: string | null;
  campaign_code_id?: string | null;
}

/** Getiren satırı → gösterim; ad / kod bulunamazsa null alan. Bilinmeyen kaynak → null (satır yok sayılır). */
export function buildUserReferral(
  row: ReferralRow | null,
  institutionNames: ReadonlyMap<string, string>,
  campaigns: ReadonlyMap<string, { code: string; name: string }>
): UserReferral | null {
  if (!row || !isReferralSource(row.source)) return null;
  if (row.source === "campaign") {
    const campaign = row.campaign_code_id ? campaigns.get(row.campaign_code_id) : undefined;
    return { source: "campaign", code: campaign?.code ?? null, name: campaign?.name ?? null };
  }
  const id = row.source === "institution" ? row.institution_id : row.tutor_institution_id;
  return { source: row.source, name: id ? (institutionNames.get(id) ?? null) : null };
}

export interface IndividualRecord {
  /** Seviye sınıfının seviyesi (9–12, 13 = Mezun); okunamazsa null. Seviye öğrencide tutulmaz, sınıftan okunur. */
  gradeLevel: number | null;
  /** 416 `students.city`; 416 yoksa alan yok. */
  city?: string | null;
  referral: UserReferral | null;
  /** 418 `student_signup_sources.heard_from`; 418 yoksa alan yok, yanıt yoksa null. */
  heardFrom?: HeardFrom | null;
}

/** "Nereden duydun?" ham değeri → bilinen seçenek ya da null. */
export function toHeardFrom(value: unknown): HeardFrom | null {
  return isHeardFrom(value) ? value : null;
}

/** Seviye etiketi: 13 → "Mezun", diğerleri "{n}. sınıf". */
export function gradeLevelLabel(level: number): string {
  return level === 13 ? "Mezun" : `${level}. sınıf`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Bağlı hesaplar — Google + Apple ile giriş (B2C görev 82, SG16: CRM'de SALT OKUNUR, kaldırma yok)
// ---------------------------------------------------------------------------------------------------------------------

/** Edoras `individual_social_identities` (438) satırı; Apple belirtecinin kendisi okunmaz, yalnız saklı mı. */
export interface UserSocialIdentityRow {
  provider: string;
  provider_email: string | null;
  created_at: string;
  last_used_at: string | null;
  apple_token_stored: boolean;
}

export type SocialProvider = "apple" | "google";

export interface UserSocialIdentity {
  provider: SocialProvider;
  /** Sağlayıcının bildirdiği e-posta (Apple'da gizli aktarma adresi olabilir). */
  email: string | null;
  /** Apple'ın gizli aktarma adresi mi (`@privaterelay.appleid.com`). */
  privateRelay: boolean;
  linkedAt: string;
  lastUsedAt: string | null;
  /**
   * Yalnız Apple: hesap silinince Apple'a iptal gönderebilmek için yenileme belirteci (şifreli) saklı mı. `false` →
   * silmede Apple iptali yapılamaz (panel günlüğe `apple-revoke-skipped` yazar). Google'da null.
   */
  appleTokenStored: boolean | null;
}

const SOCIAL_PROVIDER_ORDER: readonly SocialProvider[] = ["apple", "google"];

/** Bilinmeyen sağlayıcı satırı atılır; sıra sabit (Apple, Google). */
export function buildUserSocialIdentities(rows: readonly UserSocialIdentityRow[]): UserSocialIdentity[] {
  return SOCIAL_PROVIDER_ORDER.flatMap((provider) =>
    rows
      .filter((row) => row.provider === provider)
      .map((row) => {
        const email = row.provider_email?.trim().toLowerCase() || null;
        return {
          provider,
          email,
          privateRelay: email?.endsWith("@privaterelay.appleid.com") ?? false,
          linkedAt: row.created_at,
          lastUsedAt: row.last_used_at,
          appleTokenStored: provider === "apple" ? row.apple_token_stored : null,
        };
      })
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Kart + seçim listesi (GET /api/individual/users)
// ---------------------------------------------------------------------------------------------------------------------

export interface IndividualUserCard {
  userId: string;
  fullName: string | null;
  /** Kanonik `05…` (profil ya da telefonla girişin adresi); yoksa null ("Telefon yok"). */
  phone: string | null;
  /** Gerçek e-posta; giriş için uydurulmuş adres gösterilmez (null = "E-posta yok"). */
  email: string | null;
  /** Hesabın açıldığı an (giriş hesabı). */
  createdAt: string | null;
  lastSignInAt: string | null;
  account: AccountKind;
  /** Yalnız bireysel kurumda öğrenci satırı varsa. */
  individual: IndividualRecord | null;
  subscriptions: UserSubscription[];
  /** 421 sütunları okunabildi mi (yenileme / deneme / son eşitleme sütunları). */
  storeColumns: boolean;
  /** 420 yoksa alan yok (bölüm gizli). En yeni üstte, en çok USER_WEB_PAYMENT_LIMIT. */
  webPayments?: UserWebPayment[];
  /** 438 yoksa alan yok (bölüm gizli). Google / Apple bağları, salt okunur (SG16). */
  socialIdentities?: UserSocialIdentity[];
  deletion: { allowed: boolean; block: DeleteBlock | null; confirm: DeleteConfirmKind };
  /** "Hediye ver" (440): ücretli hak sürüyorsa kapalı. */
  gift: { allowed: boolean; block: "paid_active" | null };
  /** 440 yoksa alan yok (geçmiş gizli, düğmeler "henüz kurulmadı" der). En yeni üstte, en çok USER_GIFT_EVENT_LIMIT. */
  giftEvents?: UserGiftEvent[];
}

export interface UserChoice {
  userId: string;
  fullName: string | null;
  account: AccountKind;
  createdAt: string | null;
}

/** Arama / kart ucunun yanıtı. Kapsam dışı ya da yok → `not_found` (nötr metin; okul hesabı sızmaz). */
export type UserLookupResult =
  | { result: "not_found" }
  | { result: "card"; card: IndividualUserCard }
  | { result: "choices"; choices: UserChoice[] };

/** Birden çok hesap eşleşirse en çok bu kadarı listelenir (pratikte 2). */
export const USER_CHOICE_LIMIT = 10;

export interface UserCardInput {
  userId: string;
  profile: { full_name: string | null; phone: string | null; email: string | null; is_super_admin: boolean | null };
  /** Auth okunamadıysa null (kart yine açılır; tarih alanları boş). */
  auth: { email: string | null; createdAt: string | null; lastSignInAt: string | null } | null;
  facts: AccountFacts;
  individual: IndividualRecord | null;
  subscriptions: { rows: readonly UserSubscriptionRow[]; storeColumns: boolean };
  /** 420 yoksa null. */
  webPaymentRows: readonly UserWebPaymentRow[] | null;
  /** 440 yoksa null / yok. */
  giftEventRows?: readonly UserGiftEventRow[] | null;
  /** 438 yoksa null (ya da verilmezse). */
  socialIdentityRows?: readonly UserSocialIdentityRow[] | null;
  now: Date;
}

export function buildUserCard(input: UserCardInput): IndividualUserCard {
  const contact = accountContact(input.profile, input.auth?.email);
  const block = deleteBlock(input.facts, input.profile.is_super_admin === true);
  const subscriptions = buildUserSubscriptions(input.subscriptions.rows, input.userId, input.subscriptions.storeColumns, input.now);
  const giftBlock = giftGrantBlock(subscriptions);
  const card: IndividualUserCard = {
    userId: input.userId,
    fullName: input.profile.full_name?.trim() || null,
    phone: contact.phone,
    email: contact.email,
    createdAt: input.auth?.createdAt ?? null,
    lastSignInAt: input.auth?.lastSignInAt ?? null,
    account: accountKind(input.facts),
    individual: input.individual,
    subscriptions,
    storeColumns: input.subscriptions.storeColumns,
    deletion: { allowed: block === null, block, confirm: deleteConfirmKind(contact) },
    gift: { allowed: giftBlock === null, block: giftBlock },
  };
  if (input.giftEventRows) card.giftEvents = buildUserGiftEvents(input.giftEventRows).slice(0, USER_GIFT_EVENT_LIMIT);
  if (input.webPaymentRows) card.webPayments = buildUserWebPayments(input.webPaymentRows).slice(0, USER_WEB_PAYMENT_LIMIT);
  if (input.socialIdentityRows) card.socialIdentities = buildUserSocialIdentities(input.socialIdentityRows);
  return card;
}
