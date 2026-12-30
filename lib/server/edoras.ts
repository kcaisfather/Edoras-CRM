import "server-only";

import { COACH_START_PLATFORMS, type CoachStartRow, type PersonEventRow } from "@/lib/domain/individual/daily-report";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getEdorasAdminClient } from "@/lib/supabase/server";
import { HttpError, dbError } from "@/lib/api/server";
import type { AcademicPeriod } from "@/lib/domain/institutions/rules";
import {
  demoPanelModuleKeys,
  isPanelModuleEnableBlocked,
  mergePanelModules,
  type InstitutionPanelModuleRow,
  type PanelModuleCatalogRow,
  type PanelModuleState,
} from "@/lib/domain/institutions/panel-modules";
import type { InstitutionAdmin, InstitutionProgram, InstitutionUsage } from "@/lib/domain/institutions/types";
import {
  MESSAGING_SETTING_KEYS,
  effectiveScope,
  nextOverrides,
  presetScopeOf,
  resolveMessagingSettings,
  type FeatureSettingRow,
  type MessagingPermissions,
  type MessagingScope,
  type MessagingSettingKey,
  type TeacherMessagingRow,
} from "@/lib/domain/institutions/messaging-permissions";
import {
  ADMIN_ACCOUNT_MESSAGES,
  adminEmailChangeBlock,
  edorasLoginKind,
  leavesNoActiveAdmin,
  normalizeLoginEmail,
} from "@/lib/domain/institutions/edoras-accounts";
import {
  programFromPublisher,
  programFromMebList,
  type ObjectiveCandidate,
} from "@/lib/domain/question-pool/objective-match";
import {
  groupObjections,
  type ObjectedQuestion,
  type ObjectedQuestionRow,
  type ObjectionRow,
} from "@/lib/domain/question-pool/objections";
import { QUESTION_PROGRAMS, type QuestionProgram } from "@/lib/domain/question-pool/rules";
import type { ActiveTwinState } from "@/lib/domain/question-pool/repeat-pattern";
import {
  STORE_PLATFORMS,
  storeGroupWhere,
  storePageRange,
  type StoreGroup,
  type StoreGroupFilter,
  type StoreSubscriptionQuery,
  type StoreSubscriptionRow,
} from "@/lib/domain/individual/store-subscriptions";
import {
  withoutTakeover,
  type PeriodChainRow,
  type RefundInput,
  type StudentNameRow,
  type WebPaymentRow,
  type WebPaymentRow420,
} from "@/lib/domain/individual/web-payments";
import type {
  InstitutionRef,
  MembershipRow,
  ReferralRow,
  StudentPlacementRow,
  UserSocialIdentityRow,
  UserSubscriptionRow,
  UserWebPaymentRow,
} from "@/lib/domain/individual/user-lookup";
import { emailLookupFilter } from "@/lib/domain/individual/user-lookup";
import type { UserGiftEventRow } from "@/lib/domain/individual/gifts";
import { isHeardFrom } from "@/lib/domain/individual/campaign-codes";
import type { CoachSubscriptionRow, SignupOrigin } from "@/lib/domain/individual/growth";
import {
  SCHOOL_AI_COACH_MODULE_KEY,
  schoolAiCoachBlock,
  type SchoolAiCoachModuleRow,
  type SchoolAiCoachMonthRow,
  type SchoolAiCoachSeats,
} from "@/lib/domain/individual/school-ai-coach";
import {
  PRIVATE_LESSON_COUNTING_SETTING_KEY,
  resolvePrivateLessonCounting,
  serializePrivateLessonCounting,
  type PrivateLessonCountMode,
  type PrivateLessonCounting,
} from "@/lib/domain/institutions/private-lesson-counting";
import type { Compensator } from "./compensation";

/**
 * Edoras canlı veritabanına (edoras-admin + mobil) dokunan iki dosyadan biri (diğeri: edoras-usage.ts, salt okunur kullanım sinyalleri). Şema gerçeği edoras-admin'dedir
 * (Desktop/YKS → docs/memory/YKS/data-model.md); buradaki kolon adları oradan. Edoras şemasında hiçbir
 * değişiklik yapılmaz — yalnız okuma, demo kurum açma (edoras-admin'in scripts/seed-demo-presentation.mjs
 * ile aynı sıra: kurum → aktif yıl/dönem → auth kullanıcısı → profil → kurum üyeliği), kurumun panel modülü
 * satırı (`institution_panel_modules` upsert — edoras-admin migration 300 sözleşmesi), mesajlaşma yetkileri (modül
 * açıkken: `institution_feature_settings` mesajlaşma anahtarları upsert + öğretmenin `permission_overrides` içindeki
 * yalnız `messaging.parents` anahtarı — lib/domain/institutions/messaging-permissions.ts) ve kurum yöneticisi
 * hesapları (giriş e-postası: Auth + `profiles.email`; şifre: Auth; aktiflik: `institution_users.is_active` +
 * `profiles.is_active` — yalnız role='admin' üyeliği olan kullanıcıda, kurallar lib/domain/institutions/edoras-accounts.ts)
 * ve Bireysel (B2C) kampanya kodları (`campaign_codes` ekle / kapat / yeniden aç — Edoras migration 418; kanal raporu
 * `student_referrals` + `student_signup_sources`'u SALT okur, kurallar lib/domain/individual/) ve AI Koç web ödemeleri
 * (`individual_web_payments` + `students` ad SALT okuma; tek yazma 420 `individual_refund_web_payment` — "iade edildi")
 * ve Kullanıcı ara (G9: tek hesabın kartı, SALT okuma — "Mağazadan yeniden çek" / "Hesabı sil" buradan değil, panelin
 * bireysel sunucusundan gider: lib/server/individual-panel.ts) ve "Kurum öder" AI Koç aylık raporu (448
 * `school_ai_coach_months` + `ai_coach_school` modül durumu SALT okuma; anahtarı açma kapısı setEdorasPanelModule'de)
 * ve koltuk sayısı (465 `school_ai_coach_plans` upsert; dolu koltuk `school_ai_coach_seat_summary` SALT okuma — koltuğu
 * hangi öğrencinin alacağını kurum yöneticisi panelde seçer, CRM yazmaz).
 */

export interface EdorasInstitution {
  id: string;
  name: string;
  program: InstitutionProgram;
  isActive: boolean;
  createdAt: string | null;
}

interface InstitutionRow {
  id: string;
  name: string;
  program: InstitutionProgram;
  is_active: boolean | null;
  created_at: string | null;
}

function toInstitution(row: InstitutionRow): EdorasInstitution {
  return {
    id: row.id,
    name: row.name,
    program: row.program,
    // Edoras'ta is_active null olabilir (eski satırlar); null = aktif.
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

const INSTITUTION_COLUMNS = "id, name, program, is_active, created_at";

/** PostgREST sayfa sınırını (varsayılan 1000 satır) aşmak için sayfa sayfa okur. */
export async function fetchAll<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code?: string; message?: string } | null }>
): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await query(from, from + pageSize - 1);
    if (error) throw dbError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

export async function listEdorasInstitutions(): Promise<EdorasInstitution[]> {
  const db = getEdorasAdminClient();
  const rows = await fetchAll<InstitutionRow>((a, b) =>
    db.from("institutions").select(INSTITUTION_COLUMNS).order("name").range(a, b)
  );
  return rows.map(toInstitution);
}

export async function getEdorasInstitution(id: string): Promise<EdorasInstitution | null> {
  const { data, error } = await getEdorasAdminClient()
    .from("institutions")
    .select(INSTITUTION_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? toInstitution(data as InstitutionRow) : null;
}

async function countRows(db: SupabaseClient, table: string, filter: Record<string, string>): Promise<number> {
  let query = db.from(table).select("id", { count: "exact", head: true });
  for (const [column, value] of Object.entries(filter)) query = query.eq(column, value);
  const { count, error } = await query;
  if (error) throw dbError(error);
  return count ?? 0;
}

/** Kurum yöneticileri + öğrenci/öğretmen/sınıf sayıları (ayrıntı sayfası). */
export async function getEdorasInstitutionExtras(
  id: string
): Promise<{ admins: InstitutionAdmin[]; usage: InstitutionUsage }> {
  const db = getEdorasAdminClient();
  const [admins, students, teachers, classes] = await Promise.all([
    db
      .from("institution_users")
      .select("user_id, is_active, profiles!institution_users_user_id_fkey(full_name, email, is_super_admin)")
      .eq("institution_id", id)
      .eq("role", "admin"),
    countRows(db, "students", { institution_id: id }),
    countRows(db, "institution_users", { institution_id: id, role: "teacher" }),
    countRows(db, "classes", { institution_id: id }),
  ]);
  if (admins.error) throw dbError(admins.error);

  type Profile = { full_name: string | null; email: string | null; is_super_admin: boolean | null };
  type AdminRow = { user_id: string; is_active: boolean | null; profiles: Profile | Profile[] | null };
  const rows = (admins.data ?? []) as AdminRow[];
  const otherMemberships = await countOtherMemberships(db, id, rows.map((a) => a.user_id));
  // Giriş e-postası profilden okunur (Auth'a kullanıcı başına istek atmamak için); CRM'den değişiklik ikisini birlikte
  // yazar. Hesap işlemleri yazmadan önce Auth'taki güncel adresle yeniden denetler (getEdorasAdminAccount).
  const adminList: InstitutionAdmin[] = rows.map((a) => {
    const profile = Array.isArray(a.profiles) ? a.profiles[0] : a.profiles;
    return {
      userId: a.user_id,
      fullName: profile?.full_name ?? null,
      email: profile?.email ?? null,
      isActive: a.is_active !== false,
      loginKind: edorasLoginKind(profile?.email),
      isSuperAdmin: profile?.is_super_admin === true,
      otherMembershipCount: otherMemberships.get(a.user_id) ?? 0,
    };
  });
  return { admins: adminList, usage: { students, teachers, classes } };
}

/** Kullanıcıların BAŞKA kurumlardaki `institution_users` satır sayısı (her rol). */
async function countOtherMemberships(db: SupabaseClient, institutionId: string, userIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (userIds.length === 0) return counts;
  const { data, error } = await db
    .from("institution_users")
    .select("user_id, institution_id")
    .in("user_id", userIds)
    .neq("institution_id", institutionId);
  if (error) throw dbError(error);
  for (const row of (data ?? []) as { user_id: string; institution_id: string | null }[]) {
    counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + 1);
  }
  return counts;
}

/** Türkçe büyük/küçük harfe duyarsız ad karşılaştırması. */
function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");
}

export async function isEdorasInstitutionNameTaken(name: string): Promise<boolean> {
  const db = getEdorasAdminClient();
  const rows = await fetchAll<{ name: string }>((a, b) => db.from("institutions").select("name").order("id").range(a, b));
  const key = nameKey(name);
  return rows.some((r) => nameKey(r.name) === key);
}

/**
 * edoras-admin'in auth_user_email_taken RPC'si (migration 019; büyük harf / boşluk duyarsız). `excludeUserId`: o
 * kullanıcının kendi adresi sayılmaz (giriş e-postası değişikliği).
 */
export async function isEdorasEmailTaken(email: string, excludeUserId?: string): Promise<boolean> {
  const { data, error } = await getEdorasAdminClient().rpc("auth_user_email_taken", {
    p_email: email,
    ...(excludeUserId ? { p_exclude_user_id: excludeUserId } : {}),
  });
  if (error) throw dbError(error);
  return data === true;
}

export interface EdorasDemoInput {
  institutionName: string;
  program: InstitutionProgram;
  adminName: string;
  adminEmail: string;
  password: string;
  period: AcademicPeriod;
}

/**
 * Edoras'ta demo kurum açar: kurum + aktif öğretim yılı/dönemi + kurum yöneticisi (Auth + profil +
 * üyelik). Her başarılı adım `compensator`'a geri alma işini yazar; çağıran sonraki bir adım (CRM kaydı)
 * patlarsa `rollback()` ile hepsini siler. Aktif dönem şart: dönemi olmayan kurumda edoras-admin'in
 * yoklama/ödev/program ekranları "Aktif akademik dönem bulunamadı" verir.
 */
export async function createEdorasDemo(input: EdorasDemoInput, compensator: Compensator): Promise<{ institutionId: string }> {
  const db = getEdorasAdminClient();

  const { data: inst, error: instError } = await db
    .from("institutions")
    .insert({ name: input.institutionName, program: input.program, is_active: true })
    .select("id")
    .single();
  if (instError || !inst) throw instError ? dbError(instError) : new HttpError(500, "INTERNAL", undefined, "edoras:institution");
  const institutionId = inst.id as string;
  compensator.push("edoras:institution", async () => {
    // Açtığımız satırlar açıkça silinir (kaskada güvenilmez), sonra kurum. Edoras'ta düz DELETE
    // institutions_prevent_delete tetikleyicisine takılır (edoras-admin migration 192); bilinçli silme
    // yolu adı birebir teyit eden delete_institution_guarded RPC'si.
    for (const table of ["institution_users", "academic_terms", "academic_years"]) {
      const { error } = await db.from(table).delete().eq("institution_id", institutionId);
      if (error) throw error;
    }
    const { error } = await db.rpc("delete_institution_guarded", {
      p_institution_id: institutionId,
      p_confirm_name: input.institutionName,
    });
    if (error) throw error;
  });

  const { data: year, error: yearError } = await db
    .from("academic_years")
    .insert({
      institution_id: institutionId,
      name: input.period.yearName,
      start_date: input.period.yearStart,
      end_date: input.period.yearEnd,
      is_active: true,
    })
    .select("id")
    .single();
  if (yearError || !year) throw yearError ? dbError(yearError) : new HttpError(500, "INTERNAL", undefined, "edoras:year");

  const { error: termError } = await db.from("academic_terms").insert({
    institution_id: institutionId,
    academic_year_id: year.id,
    name: input.period.termName,
    start_date: input.period.termStart,
    end_date: input.period.termEnd,
    is_active: true,
  });
  if (termError) throw dbError(termError);

  const { data: created, error: authError } = await db.auth.admin.createUser({
    email: input.adminEmail,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.adminName },
  });
  if (authError || !created.user) {
    if (authError && (authError.status === 422 || /already/i.test(authError.message))) {
      throw new HttpError(409, "EMAIL_TAKEN");
    }
    throw new HttpError(502, "INTERNAL", undefined, `edoras:createUser:${authError?.status ?? "no-user"}`);
  }
  const userId = created.user.id;
  compensator.push("edoras:auth-user", async () => {
    const { error: profileError } = await db.from("profiles").delete().eq("id", userId);
    if (profileError) throw profileError;
    const { error } = await db.auth.admin.deleteUser(userId);
    if (error) throw error;
  });

  const { error: profileError } = await db
    .from("profiles")
    .upsert({ id: userId, full_name: input.adminName, email: input.adminEmail, is_active: true }, { onConflict: "id" });
  if (profileError) throw dbError(profileError);

  const { error: memberError } = await db
    .from("institution_users")
    .insert({ institution_id: institutionId, user_id: userId, role: "admin", is_active: true });
  if (memberError) throw dbError(memberError);
  // Üyelik profili gösteriyor: geri alırken profil/kullanıcıdan ÖNCE silinmeli (ters sıra bunu sağlar).
  compensator.push("edoras:membership", async () => {
    const { error } = await db.from("institution_users").delete().eq("institution_id", institutionId).eq("user_id", userId);
    if (error) throw error;
  });

  return { institutionId };
}

// ─── Panel modülleri (edoras-admin migration 300) ───

const PANEL_MODULE_CATALOG_COLUMNS = "key, label, description, default_enabled, sort_order";
const INSTITUTION_PANEL_MODULE_COLUMNS = "module_key, enabled, updated_at, updated_by";

/** Kurumun modül durumları (katalog ∪ kurum satırı). Kurum Edoras'ta yoksa 404. */
export async function getEdorasPanelModules(institutionId: string): Promise<PanelModuleState[]> {
  const db = getEdorasAdminClient();
  const [institution, catalog, rows] = await Promise.all([
    getEdorasInstitution(institutionId),
    db.from("panel_modules").select(PANEL_MODULE_CATALOG_COLUMNS),
    db.from("institution_panel_modules").select(INSTITUTION_PANEL_MODULE_COLUMNS).eq("institution_id", institutionId),
  ]);
  if (!institution) throw new HttpError(404, "NOT_FOUND");
  if (catalog.error) throw dbError(catalog.error);
  if (rows.error) throw dbError(rows.error);
  return mergePanelModules(
    (catalog.data ?? []) as PanelModuleCatalogRow[],
    (rows.data ?? []) as InstitutionPanelModuleRow[]
  );
}

/**
 * Yeni demoda müşteriye gösterilecek bütün modülleri açar (`demoPanelModuleKeys`). Demo açma zincirinin adımıdır:
 * geri alma işi yazmadan ÖNCE kaydedilir, sonraki bir adım patlarsa satırlar kurumdan önce silinir. Dönüş: açılanlar.
 */
export async function openEdorasDemoModules(institutionId: string, updatedBy: string, compensator: Compensator): Promise<string[]> {
  const db = getEdorasAdminClient();
  const { data, error: catalogError } = await db.from("panel_modules").select("key, default_enabled");
  if (catalogError) throw dbError(catalogError);
  const keys = demoPanelModuleKeys((data ?? []) as Pick<PanelModuleCatalogRow, "key" | "default_enabled">[]);
  if (!keys.length) return [];
  compensator.push("edoras:modules", async () => {
    const { error } = await db.from("institution_panel_modules").delete().eq("institution_id", institutionId);
    if (error) throw error;
  });
  const { error } = await db.from("institution_panel_modules").upsert(
    keys.map((key) => ({ institution_id: institutionId, module_key: key, enabled: true, updated_by: updatedBy })),
    { onConflict: "institution_id,module_key" }
  );
  if (error) throw dbError(error);
  return keys;
}

/**
 * Tek modülü kurumda açar / kapatır (satır yoksa ekler). Kapatmak Edoras'ta VERİ SİLMEZ — yalnız menü, sayfa ve
 * veri uçları kapanır. `updatedBy` Edoras'taki iz alanıdır (`crm:<ad>`). Katalogda olmayan anahtar 404.
 * Dönüş: kurumun güncel listesi.
 */
export async function setEdorasPanelModule(
  institutionId: string,
  key: string,
  enabled: boolean,
  updatedBy: string
): Promise<PanelModuleState[]> {
  const db = getEdorasAdminClient();
  const { data: module, error: moduleError } = await db.from("panel_modules").select("key").eq("key", key).maybeSingle();
  if (moduleError) throw dbError(moduleError);
  if (!module) throw new HttpError(404, "NOT_FOUND");
  const institution = await getEdorasInstitution(institutionId);
  if (!institution) throw new HttpError(404, "NOT_FOUND");
  if (isPanelModuleEnableBlocked(key, enabled, institution.name)) {
    throw new HttpError(409, "EDORAS_MODULE_SHOWCASE_ONLY", undefined, `module:${key}`);
  }
  if (key === SCHOOL_AI_COACH_MODULE_KEY && enabled) await assertSchoolAiCoachAllowed(db, institutionId);

  const { error } = await db
    .from("institution_panel_modules")
    .upsert(
      { institution_id: institutionId, module_key: key, enabled, updated_by: updatedBy },
      { onConflict: "institution_id,module_key" }
    );
  if (error) throw dbError(error);
  return getEdorasPanelModules(institutionId);
}

/**
 * "Kurum öder" AI Koç (448, DO7) yalnız YKS okulunda AÇILIR: LGS, bireysel ve özel öğretmen kurumunda 409
 * AI_COACH_SCHOOL_NOT_YKS (panel bu kurumlarda hakkı zaten vermez; fatura sözü boşa verilmesin). Kapatmak serbest.
 * `is_tutor` 412'den; anahtarın katalog satırı (448) varsa 412 de vardır.
 */
async function assertSchoolAiCoachAllowed(db: SupabaseClient, institutionId: string): Promise<void> {
  const { data, error } = await db
    .from("institutions")
    .select("program, is_individual, is_tutor")
    .eq("id", institutionId)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");
  const row = data as { program: string | null; is_individual: boolean | null; is_tutor: boolean | null };
  const block = schoolAiCoachBlock({ program: row.program, isIndividual: row.is_individual, isTutor: row.is_tutor });
  if (block) throw new HttpError(409, "AI_COACH_SCHOOL_NOT_YKS", undefined, `ai_coach_school:${block}`);
}

/**
 * "Kurum öder" AI Koç koltukları (465): CRM'in yazdığı sayı + dolu koltuk. 465 uygulanmamışsa null (kart "koltuk
 * bilgisi yok" der). Kurum Edoras'ta yoksa 404.
 */
export async function getEdorasSchoolAiCoachSeats(institutionId: string): Promise<SchoolAiCoachSeats | null> {
  if (!(await getEdorasInstitution(institutionId))) throw new HttpError(404, "NOT_FOUND");
  const { data, error } = await getEdorasAdminClient().rpc("school_ai_coach_seat_summary", {
    p_institution_id: institutionId,
  });
  if (error) {
    if (error.code === "42883" || error.code === "PGRST202") return null;
    throw dbError(error);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { seat_limit?: number; used?: number } | undefined;
  return { limit: Number(row?.seat_limit ?? 0), used: Number(row?.used ?? 0) };
}

/**
 * Koltuk sayısını yazar (KO1; sözleşmeyle). Doluluğun altına inmek serbest: verilmiş koltuklar kalır, yalnız yeni
 * koltuk engellenir (KO5). LGS / bireysel / özel öğretmen kurumunda 409 (anahtarla aynı kapı). Dönüş: güncel durum.
 */
export async function setEdorasSchoolAiCoachSeatLimit(
  institutionId: string,
  limit: number,
  updatedBy: string
): Promise<SchoolAiCoachSeats | null> {
  const db = getEdorasAdminClient();
  if (!(await getEdorasInstitution(institutionId))) throw new HttpError(404, "NOT_FOUND");
  await assertSchoolAiCoachAllowed(db, institutionId);
  const { error } = await db
    .from("school_ai_coach_plans")
    .upsert(
      { institution_id: institutionId, seat_limit: limit, updated_by: updatedBy, updated_at: new Date().toISOString() },
      { onConflict: "institution_id" }
    );
  if (error) throw dbError(error);
  return getEdorasSchoolAiCoachSeats(institutionId);
}

// ─── Mesajlaşma yetkileri (Kurum ayrıntısı → Mesajlaşma yetkileri; yalnız `messaging` modülü açıkken) ───

const MESSAGING_MODULE_KEY = "messaging";

interface TeacherMembershipRow {
  id: string;
  preset_id: string | null;
  permission_overrides: Record<string, unknown> | null;
  permission_presets: { name: string | null; permissions: Record<string, unknown> | null } | null;
  profiles: { full_name: string | null; branch: string | null } | null;
}

/** PostgREST tekil gömmeyi bazen dizi döndürür (`profiles(...)`); ikisini de tek nesneye indirir. */
function single<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

async function isMessagingModuleOn(institutionId: string): Promise<boolean> {
  const modules = await getEdorasPanelModules(institutionId);
  return modules.some((module) => module.key === MESSAGING_MODULE_KEY && module.enabled);
}

/** Yazmadan önce: modül kapalıysa 409 (Edoras paneli de modül kapalıyken bu ayarları kaydetmez). */
async function assertMessagingModuleOn(institutionId: string): Promise<void> {
  if (!(await isMessagingModuleOn(institutionId))) throw new HttpError(409, "EDORAS_MODULE_DISABLED");
}

/**
 * Kurumun mesajlaşma anahtarları + aktif öğretmenlerin `messaging.parents` değeri. Modül kapalıysa boş liste
 * (`moduleEnabled: false`). Kurum Edoras'ta yoksa 404 (getEdorasPanelModules atar). Pasif / kurumdan çıkarılmış
 * öğretmen listelenmez (giriş yapamaz; yetkisi yeniden aktifleşince panelden de ayarlanabilir).
 */
export async function getEdorasMessagingPermissions(institutionId: string): Promise<MessagingPermissions> {
  if (!(await isMessagingModuleOn(institutionId))) return { moduleEnabled: false, settings: [], teachers: [] };
  const db = getEdorasAdminClient();
  const [settings, members] = await Promise.all([
    db
      .from("institution_feature_settings")
      .select("setting_key, value")
      .eq("institution_id", institutionId)
      .in("setting_key", [...MESSAGING_SETTING_KEYS]),
    db
      .from("institution_users")
      .select("id, preset_id, permission_overrides, permission_presets(name, permissions), profiles(full_name, branch)")
      .eq("institution_id", institutionId)
      .eq("role", "teacher")
      // NULL = aktif (eski satırlar); `neq(false)` NULL'u da düşürürdü.
      .or("is_active.is.null,is_active.eq.true")
      .is("deleted_at", null),
  ]);
  if (settings.error) throw dbError(settings.error);
  if (members.error) throw dbError(members.error);

  const teachers = ((members.data ?? []) as unknown as TeacherMembershipRow[])
    .map((row): TeacherMessagingRow => {
      const preset = single(row.permission_presets);
      const profile = single(row.profiles);
      const presetScope = presetScopeOf(preset?.permissions ?? null);
      const scope = effectiveScope(preset?.permissions ?? null, row.permission_overrides);
      return {
        institutionUserId: row.id,
        fullName: profile?.full_name?.trim() || "İsimsiz öğretmen",
        branch: profile?.branch?.trim() || null,
        presetName: preset?.name?.trim() || null,
        presetScope,
        scope,
        overridden: scope !== presetScope,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "tr", { sensitivity: "base" }));

  return {
    moduleEnabled: true,
    settings: resolveMessagingSettings((settings.data ?? []) as FeatureSettingRow[]),
    teachers,
  };
}

/** Tek kurum anahtarını yazar (upsert; değer gerçek boolean — Edoras yalnız boolean'ı sayar). Dönüş: güncel durum. */
export async function setEdorasMessagingSetting(
  institutionId: string,
  key: MessagingSettingKey,
  enabled: boolean
): Promise<MessagingPermissions> {
  await assertMessagingModuleOn(institutionId);
  const { error } = await getEdorasAdminClient()
    .from("institution_feature_settings")
    .upsert(
      { institution_id: institutionId, setting_key: key, value: enabled, updated_at: new Date().toISOString() },
      { onConflict: "institution_id,setting_key" }
    );
  if (error) throw dbError(error);
  return getEdorasMessagingPermissions(institutionId);
}

/**
 * Tek öğretmenin `messaging.parents` değerini yazar. Yalnız bu kurumdaki öğretmen üyeliği (başka kurumun / rolün
 * satırı 404). Override kuralı `nextOverrides` (rolden sapmayan değer silinir). Dönüş: önceki / yeni değer + güncel
 * durum (işlem kaydı için).
 */
export async function setEdorasTeacherMessagingScope(
  institutionId: string,
  institutionUserId: string,
  scope: MessagingScope
): Promise<{ previous: MessagingScope; state: MessagingPermissions }> {
  await assertMessagingModuleOn(institutionId);
  const db = getEdorasAdminClient();
  const { data, error } = await db
    .from("institution_users")
    .select("id, permission_overrides, permission_presets(permissions)")
    .eq("id", institutionUserId)
    .eq("institution_id", institutionId)
    .eq("role", "teacher")
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");

  const row = data as unknown as Pick<TeacherMembershipRow, "permission_overrides"> & {
    permission_presets: { permissions: Record<string, unknown> | null } | null;
  };
  const presetPermissions = single(row.permission_presets)?.permissions ?? null;
  const previous = effectiveScope(presetPermissions, row.permission_overrides);
  if (previous !== scope) {
    const { error: updateError } = await db
      .from("institution_users")
      .update({ permission_overrides: nextOverrides(row.permission_overrides, presetScopeOf(presetPermissions), scope) })
      .eq("id", institutionUserId)
      .eq("institution_id", institutionId);
    if (updateError) throw dbError(updateError);
  }
  return { previous, state: await getEdorasMessagingPermissions(institutionId) };
}

// ─── Birebir sayım modu (Kurum ayrıntısı → Modüller ve yetkiler; yalnız ADMIN yazar) ───

/**
 * Kurumun birebir sayım modu (`institution_feature_settings` → `private_lesson_counting`). Satır yoksa `hours`.
 * Kurum Edoras'ta yoksa 404. Okuma hatası FIRLATILIR: `records` moddaki kurumu hatada `hours` göstermek yanıltırdı.
 */
export async function getEdorasPrivateLessonCounting(institutionId: string): Promise<PrivateLessonCounting> {
  if (!(await getEdorasInstitution(institutionId))) throw new HttpError(404, "NOT_FOUND");
  const { data, error } = await getEdorasAdminClient()
    .from("institution_feature_settings")
    .select("value")
    .eq("institution_id", institutionId)
    .eq("setting_key", PRIVATE_LESSON_COUNTING_SETTING_KEY)
    .maybeSingle();
  if (error) throw dbError(error);
  return resolvePrivateLessonCounting(data);
}

/**
 * Modu yazar (upsert). `updatedBy` Edoras'taki iz alanıdır (`crm:<ad>`). Şema değişmez: Edoras panelinin kullandığı
 * satırın aynısı. Dönüş: önceki + yeni durum (işlem kaydı için).
 */
/** Mağazadaki son mobil derlemeler (`mobile_app_versions`) — `records` kapısı için. */
export async function getEdorasMobileLatestBuilds(): Promise<Array<{ platform: string; latest_build: number | null }>> {
  const { data, error } = await getEdorasAdminClient().from("mobile_app_versions").select("platform, latest_build");
  if (error) throw dbError(error);
  return (data ?? []) as Array<{ platform: string; latest_build: number | null }>;
}

export async function setEdorasPrivateLessonCounting(
  institutionId: string,
  mode: PrivateLessonCountMode,
  updatedBy: string
): Promise<{ previous: PrivateLessonCounting; state: PrivateLessonCounting }> {
  const previous = await getEdorasPrivateLessonCounting(institutionId);
  const now = new Date().toISOString();
  const { error } = await getEdorasAdminClient()
    .from("institution_feature_settings")
    .upsert(
      {
        institution_id: institutionId,
        setting_key: PRIVATE_LESSON_COUNTING_SETTING_KEY,
        value: serializePrivateLessonCounting(mode, { updatedBy, updatedAt: now }),
        updated_at: now,
      },
      { onConflict: "institution_id,setting_key" }
    );
  if (error) throw dbError(error);
  return { previous, state: await getEdorasPrivateLessonCounting(institutionId) };
}

// ─── Kurum yöneticisi hesapları (Kurum ayrıntısı → Kurum yöneticileri; yalnız ADMIN) ───

interface EdorasAdminAccount {
  /** Auth'taki güncel giriş adresi (kurallar bununla denetlenir; ekrandaki `profiles.email` değil). */
  authEmail: string | null;
  profileEmail: string | null;
  /** Bu kurumdaki yönetici üyeliği aktif mi. */
  isActive: boolean;
}

/**
 * Hesap işlemlerinin ortak kapısı: (kurum, kullanıcı, role='admin') üyeliği yoksa 404 — CRM başka kurumun ya da
 * yönetici olmayan birinin hesabına dokunamaz. Edoras süper yöneticisi 403.
 */
async function getEdorasAdminAccount(db: SupabaseClient, institutionId: string, userId: string): Promise<EdorasAdminAccount> {
  const { data: memberships, error: memberError } = await db
    .from("institution_users")
    .select("is_active")
    .eq("institution_id", institutionId)
    .eq("user_id", userId)
    .eq("role", "admin")
    .limit(5);
  if (memberError) throw dbError(memberError);
  const rows = (memberships ?? []) as { is_active: boolean | null }[];
  if (rows.length === 0) throw new HttpError(404, "NOT_FOUND");

  const [profile, auth] = await Promise.all([
    db.from("profiles").select("email, is_super_admin").eq("id", userId).maybeSingle(),
    db.auth.admin.getUserById(userId),
  ]);
  if (profile.error) throw dbError(profile.error);
  if (auth.error || !auth.data.user) {
    if (auth.error?.status === 404) throw new HttpError(404, "NOT_FOUND");
    throw new HttpError(502, "INTERNAL", undefined, `edoras:getUser:${auth.error?.status ?? "no-user"}`);
  }
  const profileRow = profile.data as { email: string | null; is_super_admin: boolean | null } | null;
  if (profileRow?.is_super_admin === true) throw new HttpError(403, "EDORAS_SUPER_ADMIN");
  return {
    authEmail: auth.data.user.email ?? null,
    profileEmail: profileRow?.email ?? null,
    isActive: rows.some((r) => r.is_active !== false),
  };
}

/**
 * Giriş e-postasını değiştirir (edoras-admin `updateTeacherForAdmin` ile aynı sıra): kurallar → Auth'ta başka hesapta
 * var mı → Auth (`email_confirm: true`: onay e-postası gitmez; eski adresle giriş hemen biter, şifre değişmez) →
 * `profiles.email`. Edoras'ta auth.users → profiles tetikleyicisi yok, profil ayrıca yazılır. İki yazım arasında
 * transaction yok: profil yazılamazsa Auth eski adrese döndürülür. Değişiklik HESABIN tamamına işler (başka kurumdaki
 * üyelikler dahil; aynı hesabın veli girişi telefonla adresi aramayla bulduğu için kırılmaz).
 */
export async function updateEdorasAdminEmail(
  institutionId: string,
  userId: string,
  rawEmail: string
): Promise<{ changed: boolean }> {
  const db = getEdorasAdminClient();
  const account = await getEdorasAdminAccount(db, institutionId, userId);
  const email = normalizeLoginEmail(rawEmail);
  const block = adminEmailChangeBlock({ currentEmail: account.authEmail, nextEmail: email, isSuperAdmin: false });
  if (block === "loginNotEmail") throw new HttpError(409, "EDORAS_LOGIN_NOT_EMAIL");
  if (block === "reservedDomain") throw new HttpError(400, "VALIDATION", { email: ADMIN_ACCOUNT_MESSAGES.emailReserved });
  if (block === "same") {
    // Auth zaten bu adreste; profil geride kaldıysa (elle düzeltme kalıntısı) eşitlenir.
    if (normalizeLoginEmail(account.profileEmail ?? "") !== email) {
      const { error } = await db.from("profiles").update({ email }).eq("id", userId);
      if (error) throw dbError(error);
    }
    return { changed: false };
  }

  if (await isEdorasEmailTaken(email, userId)) throw new HttpError(409, "EMAIL_TAKEN");

  const { error: authError } = await db.auth.admin.updateUserById(userId, { email, email_confirm: true });
  if (authError) {
    if (authError.status === 422 || /already/i.test(authError.message)) throw new HttpError(409, "EMAIL_TAKEN");
    throw new HttpError(502, "INTERNAL", undefined, `edoras:updateUser:${authError.status ?? "?"}`);
  }

  const { error: profileError } = await db.from("profiles").update({ email }).eq("id", userId);
  if (profileError) {
    if (account.authEmail) {
      const { error: restoreError } = await db.auth.admin.updateUserById(userId, { email: account.authEmail, email_confirm: true });
      // Kişisel veri loglanmaz: yalnız durum kodu.
      if (restoreError) console.error(`[edoras] giriş e-postası geri alınamadı (${restoreError.status ?? "?"})`);
    }
    throw dbError(profileError);
  }
  return { changed: true };
}

/**
 * Yeni şifre yazar (eski şifreyle giriş hemen biter). Şifreyi çağıran üretir ve yalnız yanıtta bir kez gösterir;
 * Edoras da şifre saklamaz (`user_metadata.initial_password` bilinçli olarak kaldırıldı — JWT'ye giriyordu).
 * Dönüş: girişte yazılacak kimliği kurmak için Auth'taki adres.
 */
export async function setEdorasAdminPassword(
  institutionId: string,
  userId: string,
  password: string
): Promise<{ authEmail: string | null }> {
  const db = getEdorasAdminClient();
  const account = await getEdorasAdminAccount(db, institutionId, userId);
  const { error } = await db.auth.admin.updateUserById(userId, { password });
  if (error) throw new HttpError(502, "INTERNAL", undefined, `edoras:updatePassword:${error.status ?? "?"}`);
  return { authEmail: account.authEmail };
}

/**
 * Yönetici üyeliğini bu kurumda aktif / pasif yapar (edoras-admin `setTeacherActiveForAdmin` gibi: hesap silinmez,
 * ban yok). Pasif yöneticiyi mobil uygulama içeri almaz (veliyse veli olarak girer) ve personel RLS'i
 * (`iu.is_active = true`) okumayı keser. ⚠️ edoras-admin WEB paneli (resolve_user_role / middleware /
 * getAdminInstitutionContext) bugün `is_active`'i yalnız öğretmende uygular — pasif yönetici web paneline girebilir.
 *
 * `profiles.is_active` (Edoras'ta kapı değil, gösterim bayrağı) aktifleşince açılır; pasifte yalnız kişinin başka AKTİF
 * personel üyeliği yoksa kapanır. Kurumdaki son aktif yönetici `confirmLastAdmin` olmadan pasife alınmaz (409).
 */
export async function setEdorasAdminActive(
  institutionId: string,
  userId: string,
  active: boolean,
  confirmLastAdmin: boolean
): Promise<{ changed: boolean }> {
  const db = getEdorasAdminClient();
  const account = await getEdorasAdminAccount(db, institutionId, userId);
  if (account.isActive === active) return { changed: false };

  if (!active) {
    const { data, error } = await db
      .from("institution_users")
      .select("user_id, is_active")
      .eq("institution_id", institutionId)
      .eq("role", "admin");
    if (error) throw dbError(error);
    const admins = ((data ?? []) as { user_id: string; is_active: boolean | null }[]).map((r) => ({
      userId: r.user_id,
      isActive: r.is_active !== false,
    }));
    if (leavesNoActiveAdmin(admins, userId) && !confirmLastAdmin) throw new HttpError(409, "EDORAS_LAST_ADMIN");
  }

  // Önce üyelik (asıl kapı): sonraki adım düşse bile durum değişmiş olur; işlem tekrar çalıştırılabilir.
  const { error: memberError } = await db
    .from("institution_users")
    .update({ is_active: active })
    .eq("institution_id", institutionId)
    .eq("user_id", userId)
    .eq("role", "admin");
  if (memberError) throw dbError(memberError);

  let profileActive: boolean | null = active ? true : null;
  if (!active) {
    const { data, error } = await db.from("institution_users").select("institution_id, role, is_active").eq("user_id", userId);
    if (error) throw dbError(error);
    type MembershipRow = { institution_id: string | null; role: string | null; is_active: boolean | null };
    const otherActiveStaff = ((data ?? []) as MembershipRow[]).some(
      (r) =>
        (r.role === "admin" || r.role === "teacher") &&
        r.is_active !== false &&
        !(r.institution_id === institutionId && r.role === "admin")
    );
    if (!otherActiveStaff) profileActive = false;
  }
  if (profileActive !== null) {
    const { error } = await db.from("profiles").update({ is_active: profileActive }).eq("id", userId);
    if (error) throw dbError(error);
  }
  return { changed: true };
}

/** Bir kazanım koduna sahip `objective_registry` satırları. Kayıtta olmayan (üretilmiş) kazanım aday değildir. */
export async function findEdorasObjectiveCandidates(code: string): Promise<ObjectiveCandidate[]> {
  const db = getEdorasAdminClient();
  const [meb, learning, publisher] = await Promise.all([
    db
      .from("objective_registry")
      .select("id, meb_objectives!inner(code, subject_label, program)")
      .eq("meb_objectives.code", code),
    db
      .from("objective_registry")
      .select("id, learning_objectives!inner(code, topics(subjects(name, education_categories(program))))")
      .eq("learning_objectives.code", code),
    db
      .from("objective_registry")
      .select("id, publisher_objectives!inner(code, subject_label, grade_label)")
      .eq("publisher_objectives.code", code),
  ]);
  const error = meb.error ?? learning.error ?? publisher.error;
  if (error) throw dbError(error);

  type Meb = { id: number; meb_objectives: { subject_label: string | null; program: string | null } };
  type Publisher = { id: number; publisher_objectives: { subject_label: string | null; grade_label: string | null } };
  type Learning = {
    id: number;
    learning_objectives: {
      topics: { subjects: { name: string | null; education_categories: { program: string | null } | null } | null } | null;
    };
  };
  const asProgram = (value: string | null | undefined): QuestionProgram | null =>
    (QUESTION_PROGRAMS as readonly string[]).includes(value ?? "") ? (value as QuestionProgram) : null;
  return [
    ...((meb.data ?? []) as unknown as Meb[]).map((r) => ({
      objectiveId: r.id,
      source: "meb" as const,
      subjectLabel: r.meb_objectives.subject_label ?? null,
      program: programFromMebList(r.meb_objectives.program),
    })),
    ...((learning.data ?? []) as unknown as Learning[]).map((r) => ({
      objectiveId: r.id,
      source: "learning_objective" as const,
      subjectLabel: r.learning_objectives.topics?.subjects?.name ?? null,
      program: asProgram(r.learning_objectives.topics?.subjects?.education_categories?.program),
    })),
    ...((publisher.data ?? []) as unknown as Publisher[]).map((r) => ({
      objectiveId: r.id,
      source: "publisher" as const,
      subjectLabel: r.publisher_objectives.subject_label ?? null,
      program: programFromPublisher(r.publisher_objectives.grade_label, r.publisher_objectives.subject_label),
    })),
  ];
}

export type EdorasMiniTestQuestion = {
  crm_question_id: string;
  /** Boş = kazanımı güvenle eşleşmeyen AIG sorusu; o zaman `topic_id` dolu gelir (`aigTopicId`). */
  objective_id: number | null;
  /**
   * Panel migration 478. Verilmezse panel tetikleyicisi kazanımın konu bağından seçer; verilirse aynen yazılır
   * (kazanımsız AIG sorusu). Alan hiç gönderilmezse yeniden onayda paneldeki konu korunur.
   */
  topic_id?: number;
  /** Panel migration 480: aynı AIG kalıbının ortak anahtarı (`variantGroupOf`); LLM sorusunda null. */
  variant_group: string | null;
  /** Panel migration 384: NOT NULL. Düello ve Mini Test öğrencinin kurum programıyla süzer. */
  program: QuestionProgram;
  subject: string;
  stem: string;
  options: string[];
  answer_key: string;
  explanation: string | null;
  /** Panel migration 446; tahmini, boş olabilir. */
  difficulty: "easy" | "medium" | "hard" | null;
};

/** Onaylanan soru (yeniden onayda aynı satır güncellenir, tekrar açılır). */
export async function upsertEdorasMiniTestQuestion(question: EdorasMiniTestQuestion): Promise<void> {
  const { error } = await getEdorasAdminClient()
    .from("mini_test_questions")
    .upsert({ ...question, active: true, updated_at: new Date().toISOString() }, { onConflict: "crm_question_id" });
  if (error) throw dbError(error);
}

/** Satır yoksa (hiç aktarılmamış soru) etkisizdir. Silinmez: öğrencilerin geçmiş cevapları ona bağlı. */
export async function deactivateEdorasMiniTestQuestion(crmQuestionId: string): Promise<void> {
  const { error } = await getEdorasAdminClient()
    .from("mini_test_questions")
    .update({ active: false, updated_at: new Date().toISOString() })
    .eq("crm_question_id", crmQuestionId);
  if (error) throw dbError(error);
}

// --- Sorunun konusu (Edoras migration 478 `mini_test_questions.topic_id`; elle seçim 04.12) ---

/** Etkin satırların konusu: CRM kimliği → konu (boş = konusuz). Panelde etkin olmayan soru haritada yok. */
export async function listEdorasActiveMiniTestTopics(crmQuestionIds: string[]): Promise<Map<string, number | null>> {
  if (crmQuestionIds.length === 0) return new Map();
  const { data, error } = await getEdorasAdminClient()
    .from("mini_test_questions")
    .select("crm_question_id, topic_id")
    .eq("active", true)
    .in("crm_question_id", crmQuestionIds);
  if (error) throw dbError(error);
  return new Map(
    ((data ?? []) as { crm_question_id: string; topic_id: number | null }[]).map((r) => [r.crm_question_id, r.topic_id]),
  );
}

/**
 * Verilen CRM sorularından panelde etkin olanların sayısı ile bağlı oldukları kazanım ve konunun etkin soru sayıları
 * (tekrar kalıp kuralı: `isRepeatPattern`). Aynı kalıp + kazanım kodu aynı yere yazıldığından ilk ikizin bağı yeter.
 */
export async function getEdorasActiveTwinState(crmQuestionIds: string[], program: QuestionProgram): Promise<ActiveTwinState> {
  if (crmQuestionIds.length === 0) return { twinCount: 0, targetCounts: [] };
  const db = getEdorasAdminClient();
  const { data, error } = await db
    .from("mini_test_questions")
    .select("objective_id, topic_id")
    .eq("active", true)
    .in("crm_question_id", crmQuestionIds);
  if (error) throw dbError(error);
  const twins = (data ?? []) as { objective_id: number | null; topic_id: number | null }[];
  if (twins.length === 0) return { twinCount: 0, targetCounts: [] };
  const targets = (["objective_id", "topic_id"] as const).flatMap((column) => {
    const id = twins[0][column];
    return id === null ? [] : [{ column, id }];
  });
  const targetCounts = await Promise.all(
    targets.map(async ({ column, id }) => {
      const { count, error: countError } = await db
        .from("mini_test_questions")
        .select("id", { count: "exact", head: true })
        .eq("active", true)
        .eq("program", program)
        .eq(column, id);
      if (countError) throw dbError(countError);
      return count ?? 0;
    }),
  );
  return { twinCount: twins.length, targetCounts };
}

/** Panelde satırı olan (etkin ya da pasif) soruların CRM kimlikleri: "hiç aktarılmamış" ile "geri alınmış" ayrımı. */
export async function listEdorasMiniTestCrmQuestionIds(): Promise<Set<string>> {
  const db = getEdorasAdminClient();
  const rows = await fetchAll<{ crm_question_id: string }>((a, b) =>
    db.from("mini_test_questions").select("crm_question_id").order("id").range(a, b),
  );
  return new Set(rows.map((r) => r.crm_question_id));
}

/** Konusu boş, etkin YKS sorularının CRM kimlikleri (onay ekranı "Konusuz" süzgeci). */
export async function listEdorasTopiclessMiniTestQuestionIds(): Promise<string[]> {
  const db = getEdorasAdminClient();
  const rows = await fetchAll<{ crm_question_id: string }>((a, b) =>
    db
      .from("mini_test_questions")
      .select("crm_question_id")
      .eq("active", true)
      .eq("program", "yks")
      .is("topic_id", null)
      .order("created_at", { ascending: false })
      .range(a, b),
  );
  return rows.map((r) => r.crm_question_id);
}

export type EdorasMiniTestQuestionTopic = { objectiveId: number | null; topicId: number | null; active: boolean };

export async function getEdorasMiniTestQuestionTopic(crmQuestionId: string): Promise<EdorasMiniTestQuestionTopic | null> {
  const { data, error } = await getEdorasAdminClient()
    .from("mini_test_questions")
    .select("objective_id, topic_id, active")
    .eq("crm_question_id", crmQuestionId)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) return null;
  const row = data as { objective_id: number | null; topic_id: number | null; active: boolean };
  return { objectiveId: row.objective_id, topicId: row.topic_id, active: row.active };
}

/** Kazanımın konu bağları (reddedilen dahil; süzme `buildTopicChoices`'ta). */
export async function listEdorasObjectiveTopicLinks(objectiveId: number): Promise<{ topicId: number; status: string }[]> {
  const { data, error } = await getEdorasAdminClient()
    .from("objective_topic_links")
    .select("topic_id, status")
    .eq("objective_id", objectiveId);
  if (error) throw dbError(error);
  return ((data ?? []) as { topic_id: number; status: string }[]).map((r) => ({ topicId: r.topic_id, status: r.status }));
}

export type EdorasCatalogTopic = {
  id: number;
  name: string;
  subject: string;
  exam: "TYT" | "AYT";
  subjectOrder: number | null;
};

type OneOrMany<T> = T | T[] | null;
type CatalogTopicRow = {
  id: number;
  name: string;
  subject: OneOrMany<{ name: string; sort_order: number | null; category: OneOrMany<{ name: string }> }>;
};
const firstOf = <T>(value: OneOrMany<T> | undefined): T | null => (Array.isArray(value) ? (value[0] ?? null) : (value ?? null));

let catalogCache: { at: number; topics: EdorasCatalogTopic[] } | null = null;
const CATALOG_TTL_MS = 10 * 60 * 1000;

/**
 * Ortak TYT/AYT konu kataloğu (kurum dersi değil: `subjects.institution_id` boş). 478'in konu kuralıyla aynı aile.
 * 10 dakika süreç içinde saklanır (katalog nadiren değişir; liste her açılışta okunur).
 */
export async function listEdorasYksCatalogTopics(): Promise<EdorasCatalogTopic[]> {
  if (catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.topics;
  const db = getEdorasAdminClient();
  const rows = await fetchAll<CatalogTopicRow>(
    (a, b) =>
      db
        .from("topics")
        .select("id, name, subject:subjects!inner(name, sort_order, category:education_categories!inner(name))")
        .is("subject.institution_id", null)
        .eq("subject.category.program", "yks")
        .in("subject.category.name", ["TYT", "AYT"])
        .order("id")
        .range(a, b) as unknown as PromiseLike<{ data: CatalogTopicRow[] | null; error: { code?: string; message?: string } | null }>,
  );
  const topics: EdorasCatalogTopic[] = [];
  for (const row of rows) {
    const subject = firstOf(row.subject);
    const exam = firstOf(subject?.category)?.name;
    if (!subject || (exam !== "TYT" && exam !== "AYT")) continue;
    topics.push({ id: row.id, name: row.name, subject: subject.name, exam, subjectOrder: subject.sort_order });
  }
  catalogCache = { at: Date.now(), topics };
  return topics;
}

/** Konuyu elle yazar (etkin ya da pasif satır). Satır yoksa false. */
export async function setEdorasMiniTestQuestionTopic(crmQuestionId: string, topicId: number): Promise<boolean> {
  const { data, error } = await getEdorasAdminClient()
    .from("mini_test_questions")
    .update({ topic_id: topicId, updated_at: new Date().toISOString() })
    .eq("crm_question_id", crmQuestionId)
    .select("crm_question_id");
  if (error) throw dbError(error);
  return (data ?? []).length > 0;
}

// --- Bilgi kartı (Edoras migration 379 `flashcards`) ---

export type EdorasFlashcard = {
  crm_card_id: string;
  objective_id: number;
  subject: string;
  front: string;
  back: string;
  sort_order: number;
};

/** Kazanım panelde var mı (`objective_registry`). Yoksa deste onaylı kalır ama panele gitmez. */
export async function edorasObjectiveExists(objectiveId: number): Promise<boolean> {
  const { data, error } = await getEdorasAdminClient()
    .from("objective_registry")
    .select("id")
    .eq("id", objectiveId)
    .maybeSingle();
  if (error) throw dbError(error);
  return data !== null;
}

/** Onaylanan destenin kartları (yeniden onayda aynı satırlar güncellenir, tekrar açılır). */
export async function upsertEdorasFlashcards(cards: EdorasFlashcard[]): Promise<void> {
  if (cards.length === 0) return;
  const now = new Date().toISOString();
  const { error } = await getEdorasAdminClient()
    .from("flashcards")
    .upsert(
      cards.map((card) => ({ ...card, active: true, updated_at: now })),
      { onConflict: "crm_card_id" },
    );
  if (error) throw dbError(error);
}

/** Satırı olmayan kart etkisizdir. Silinmez: öğrencilerin desteleri (`flashcard_sessions.card_ids`) ona bağlı. */
export async function deactivateEdorasFlashcards(crmCardIds: string[]): Promise<void> {
  if (crmCardIds.length === 0) return;
  const { error } = await getEdorasAdminClient()
    .from("flashcards")
    .update({ active: false, updated_at: new Date().toISOString() })
    .in("crm_card_id", crmCardIds);
  if (error) throw dbError(error);
}

export async function listEdorasActiveFlashcardIds(crmCardIds: string[]): Promise<Set<string>> {
  if (crmCardIds.length === 0) return new Set();
  const { data, error } = await getEdorasAdminClient()
    .from("flashcards")
    .select("crm_card_id")
    .eq("active", true)
    .in("crm_card_id", crmCardIds);
  if (error) throw dbError(error);
  return new Set(((data ?? []) as { crm_card_id: string }[]).map((r) => r.crm_card_id));
}

// --- Soru itirazları (Edoras migration 398 `mini_test_question_objections`) ---

/**
 * Öğrencinin mobilde bıraktığı AÇIK itirazlar, soruya göre toplu (çok itiraz alan üstte). Öğrenci kimliği CRM'e hiç
 * gelmez (yalnız neden + serbest not). Soru gizlenmez; karar insanda: `revokeQuestionApproval` ya da itirazı kapat.
 */
export async function listEdorasOpenQuestionObjections(): Promise<ObjectedQuestion[]> {
  const admin = getEdorasAdminClient();
  const rows = await fetchAll<ObjectionRow>((from, to) =>
    admin
      .from("mini_test_question_objections")
      .select("question_id, reason, note, source, created_at")
      .eq("status", "OPEN")
      .order("created_at", { ascending: false })
      .range(from, to)
  );
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.map((r) => r.question_id))];
  const questions: ObjectedQuestionRow[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin
      .from("mini_test_questions")
      .select("id, crm_question_id, subject, stem, options, answer_key, explanation, active")
      .in("id", ids.slice(i, i + 200));
    if (error) throw dbError(error);
    questions.push(...((data ?? []) as ObjectedQuestionRow[]));
  }
  return groupObjections(rows, questions);
}

/** Sorunun açık itirazlarını kapatır (çözüldü / yok sayıldı). Açık itiraz yoksa etkisizdir. */
export async function closeEdorasQuestionObjections(questionId: string, status: "RESOLVED" | "DISMISSED"): Promise<void> {
  const { error } = await getEdorasAdminClient()
    .from("mini_test_question_objections")
    .update({ status, resolved_at: new Date().toISOString() })
    .eq("question_id", questionId)
    .eq("status", "OPEN");
  if (error) throw dbError(error);
}

/** Panel soru kimliği → CRM havuz kimliği (itirazdan "Onayı geri al" için). Yoksa null. */
export async function getEdorasQuestionCrmId(questionId: string): Promise<string | null> {
  const { data, error } = await getEdorasAdminClient()
    .from("mini_test_questions")
    .select("crm_question_id")
    .eq("id", questionId)
    .maybeSingle();
  if (error) throw dbError(error);
  return (data as { crm_question_id: string } | null)?.crm_question_id ?? null;
}

// --- Bireysel (B2C): kampanya kodları + kanal raporu (Edoras migration 418; `student_referrals` 412'den, 418 genişletti) ---
//
// ⚠️ 418 canlıya uygulanmadan bu tablolar / sütunlar YOK: `campaign_codes` ve `student_signup_sources` PGRST205 →
// CONFIG_MISSING (503); `student_referrals.institution_id / campaign_code_id` 42703 → INTERNAL (500). Kanal raporu bu yüzden
// önce yeni tabloyu okur (anlaşılır 503 önce gelsin). Öğrenci kimliği / adı hiç okunmaz.

export type EdorasCampaignCodeRow = {
  id: string;
  code: string;
  name: string;
  owner_name: string;
  owner_type: string;
  expires_at: string | null;
  disabled_at: string | null;
  created_at: string;
};

const CAMPAIGN_CODE_COLUMNS = "id, code, name, owner_name, owner_type, expires_at, disabled_at, created_at";

/** Bütün kampanya kodları, en yeni üstte (elle üretilir, onlarca satır). */
export async function listEdorasCampaignCodes(): Promise<EdorasCampaignCodeRow[]> {
  const db = getEdorasAdminClient();
  return fetchAll<EdorasCampaignCodeRow>((a, b) =>
    db.from("campaign_codes").select(CAMPAIGN_CODE_COLUMNS).order("created_at", { ascending: false }).order("id").range(a, b)
  );
}

export async function getEdorasCampaignCode(id: string): Promise<EdorasCampaignCodeRow | null> {
  const { data, error } = await getEdorasAdminClient().from("campaign_codes").select(CAMPAIGN_CODE_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw dbError(error);
  return (data as EdorasCampaignCodeRow | null) ?? null;
}

/** Yeni kod. Aynı kod varsa (kapalı dahil) unique ihlali → 409 CAMPAIGN_CODE_TAKEN (lib/api/db-errors.ts). */
export async function insertEdorasCampaignCode(row: {
  code: string;
  name: string;
  owner_name: string;
  owner_type: string;
  expires_at: string | null;
  created_by: string | null;
}): Promise<EdorasCampaignCodeRow> {
  const { data, error } = await getEdorasAdminClient().from("campaign_codes").insert(row).select(CAMPAIGN_CODE_COLUMNS).single();
  if (error) throw dbError(error);
  return data as EdorasCampaignCodeRow;
}

/**
 * Kapat (`disabled_at = now`) / yeniden aç (`disabled_at = null`). Koşullu: yalnız durumu gerçekten değişen satır yazılır;
 * değişmediyse (zaten kapalı / açık ya da yok) null döner.
 */
export async function setEdorasCampaignCodeDisabled(id: string, disabled: boolean): Promise<EdorasCampaignCodeRow | null> {
  const base = getEdorasAdminClient()
    .from("campaign_codes")
    .update({ disabled_at: disabled ? new Date().toISOString() : null })
    .eq("id", id);
  const { data, error } = await (disabled ? base.is("disabled_at", null) : base.not("disabled_at", "is", null))
    .select(CAMPAIGN_CODE_COLUMNS)
    .maybeSingle();
  if (error) throw dbError(error);
  return (data as EdorasCampaignCodeRow | null) ?? null;
}

/** Kampanya kodu getiren satırlarının kod kimlikleri (tüm zamanlar) — kod başına kayıt sayısı için. */
export async function listEdorasCampaignReferralCodeIds(): Promise<{ campaign_code_id: string | null }[]> {
  const db = getEdorasAdminClient();
  return fetchAll<{ campaign_code_id: string | null }>((a, b) =>
    db.from("student_referrals").select("campaign_code_id").eq("source", "campaign").order("student_id").range(a, b)
  );
}

export type EdorasReferralRow = {
  source: string;
  tutor_institution_id: string | null;
  institution_id: string | null;
  campaign_code_id: string | null;
};

/** Getiren satırları, `created_at` ∈ [start, end). Yalnız kaynak sütunları (öğrenci kimliği seçilmez). */
export async function listEdorasReferralsBetween(start: string, end: string): Promise<EdorasReferralRow[]> {
  const db = getEdorasAdminClient();
  return fetchAll<EdorasReferralRow>((a, b) =>
    db
      .from("student_referrals")
      .select("source, tutor_institution_id, institution_id, campaign_code_id")
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at", { ascending: false })
      .order("student_id")
      .range(a, b)
  );
}

/** "Nereden duydun?" yanıtları, `created_at` ∈ [start, end). Yalnız yanıt (öğrenci kimliği seçilmez). */
export async function listEdorasSignupSourcesBetween(start: string, end: string): Promise<{ heard_from: string }[]> {
  const db = getEdorasAdminClient();
  return fetchAll<{ heard_from: string }>((a, b) =>
    db
      .from("student_signup_sources")
      .select("heard_from")
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at", { ascending: false })
      .order("student_id")
      .range(a, b)
  );
}

/** Kurum kimliği → ad (özel ders kurumunun adı = öğretmenin adı). 200'erli parçalar. */
export async function getEdorasInstitutionNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const db = getEdorasAdminClient();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("institutions").select("id, name").in("id", ids.slice(i, i + 200));
    if (error) throw dbError(error);
    for (const row of (data ?? []) as { id: string; name: string }[]) out.set(row.id, row.name);
  }
  return out;
}

/** Kampanya kodları kimliğe göre (kanal raporundaki ad + sahip). 200'erli parçalar. */
export async function getEdorasCampaignCodesByIds(ids: string[]): Promise<EdorasCampaignCodeRow[]> {
  const out: EdorasCampaignCodeRow[] = [];
  const db = getEdorasAdminClient();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("campaign_codes").select(CAMPAIGN_CODE_COLUMNS).in("id", ids.slice(i, i + 200));
    if (error) throw dbError(error);
    out.push(...((data ?? []) as EdorasCampaignCodeRow[]));
  }
  return out;
}

// --- Bireysel (B2C): AI Koç web ödemeleri (Edoras migration 420) ---
//
// ⚠️ 420 canlıya uygulanmadan `individual_web_payments` ve `individual_refund_web_payment` YOK → PGRST205 / PGRST202
// (ya da 42P01 / 42883) → CONFIG_MISSING (503); ekran "henüz kurulmadı" der. Okuma: ayın ödenmiş + iade satırları
// (420 `individual_web_payments_paid_idx` kısmi indeksi), öğrenci adı (`students.user_id`), aynı döneme bağlı ödemeler
// (`user_id` indeksiyle; `subscription_id` üzerinde indeks yok). Yazma YALNIZ iade fonksiyonu (satırı CRM yazmaz).

// Tek literal (birleştirilmiş dize supabase-js'in sütun tipi çözümlemesini bozar). İkincisi 421'in iki sütunu (MS6 devir)
// ve 485'in iade tutarı olmadan: sütun yok → 42703; o zaman 420 sütunlarıyla yeniden okunur, bu alanlar boş kalır.
const WEB_PAYMENT_COLUMNS =
  "provider_order_id, user_id, product_id, months, amount_kurus, paid_total_kurus, vat_rate_percent, status, settle_outcome, payer_name, payer_email, payer_phone, payer_city, payer_district, period_start, period_end, subscription_id, paid_at, refunded_at, refunded_by, takeover_at, refund_suggested_kurus, refunded_kurus";
const WEB_PAYMENT_COLUMNS_420 =
  "provider_order_id, user_id, product_id, months, amount_kurus, paid_total_kurus, vat_rate_percent, status, settle_outcome, payer_name, payer_email, payer_phone, payer_city, payer_district, period_start, period_end, subscription_id, paid_at, refunded_at, refunded_by";

/** PostgREST "sütun yok" (42703) → dbError gerekçesi; yalnız eksik migration'a düşmek için kullanılır. */
export function isMissingColumn(err: unknown): boolean {
  return err instanceof HttpError && err.reason === "db:42703";
}

/** Ödenmiş + iade edilmiş web ödemeleri, `paid_at` ∈ [start, end), en yeni üstte. */
export async function listEdorasWebPaymentsPaidBetween(start: string, end: string): Promise<WebPaymentRow[]> {
  const db = getEdorasAdminClient();
  try {
    return await fetchAll<WebPaymentRow>((a, b) =>
      db
        .from("individual_web_payments")
        .select(WEB_PAYMENT_COLUMNS)
        .in("status", ["paid", "refunded"])
        .gte("paid_at", start)
        .lt("paid_at", end)
        .order("paid_at", { ascending: false })
        .order("id")
        .range(a, b)
    );
  } catch (err) {
    if (!isMissingColumn(err)) throw err;
    const rows = await fetchAll<WebPaymentRow420>((a, b) =>
      db
        .from("individual_web_payments")
        .select(WEB_PAYMENT_COLUMNS_420)
        .in("status", ["paid", "refunded"])
        .gte("paid_at", start)
        .lt("paid_at", end)
        .order("paid_at", { ascending: false })
        .order("id")
        .range(a, b)
    );
    return rows.map(withoutTakeover);
  }
}

/** Hesap kimlikleri → öğrenci adları (`students.user_id`; bir hesabın birden çok satırı olabilir). 200'erli parçalar. */
export async function getEdorasStudentNamesByUserIds(userIds: string[]): Promise<StudentNameRow[]> {
  const out: StudentNameRow[] = [];
  const db = getEdorasAdminClient();
  for (let i = 0; i < userIds.length; i += 200) {
    const { data, error } = await db.from("students").select("user_id, full_name").in("user_id", userIds.slice(i, i + 200));
    if (error) throw dbError(error);
    out.push(...((data ?? []) as StudentNameRow[]));
  }
  return out;
}

/**
 * Bu hesapların döneme bağlı, iade edilmemiş web ödemeleri (tüm zamanlar) — aynı `subscription_id`'yi paylaşan ödemeler
 * aynı kişinindir, bu yüzden `user_id` indeksiyle okunur. 200'erli parçalar.
 */
export async function listEdorasPaidWebPaymentChains(userIds: string[]): Promise<PeriodChainRow[]> {
  const out: PeriodChainRow[] = [];
  const db = getEdorasAdminClient();
  for (let i = 0; i < userIds.length; i += 200) {
    const chunk = userIds.slice(i, i + 200);
    const rows = await fetchAll<PeriodChainRow>((a, b) =>
      db
        .from("individual_web_payments")
        .select("provider_order_id, subscription_id, status")
        .in("user_id", chunk)
        .eq("status", "paid")
        .not("subscription_id", "is", null)
        .order("id")
        .range(a, b)
    );
    out.push(...rows);
  }
  return out;
}

/**
 * İade işareti (420 / 485 `individual_refund_web_payment`, kilitli): tutar kaydedilir; tam iadede ya da ekip "kapansın"
 * dediğinde ödeme `refunded` olur ve bağlı AI Koç dönemi HEMEN kapanır. Ham jsonb döner (lib/domain/individual/web-payments.ts → parseRefundResult).
 */
export async function refundEdorasWebPayment(orderId: string, actor: string, input: RefundInput): Promise<unknown> {
  const { data, error } = await getEdorasAdminClient().rpc("individual_refund_web_payment", {
    p_order_id: orderId,
    p_actor: actor,
    p_amount_kurus: input.amountKurus,
    p_close_access: input.closeAccess,
    p_previous_kurus: input.previousKurus,
  });
  if (error) throw dbError(error);
  return data;
}

// --- Bireysel (B2C): AI Koç mağaza abonelikleri (Edoras 403 + migration 421) — CRM "Mağaza" sekmesi, SALT OKUMA ---
//
// ⚠️ `individual_subscriptions` canlıda VAR (403/404) ama 421 sütunları (`environment`, `auto_renew`, `claimed_user_id`,
// `store_synced_at`) 421 uygulanmadan YOK → PostgREST 42703; burada 503 CONFIG_MISSING'e çevrilir, ekran "henüz kurulmadı"
// der. Sorgu sayısı sayfadaki satırdan bağımsız: dört grup sayısı (head) + bir sayfa + öğrenci adları (200'erli).
// Sıralama `updated_at desc` için indeks yok (403'te yalnız `(user_id, updated_at desc)`); tablo hesap başına birkaç satır
// (10 bin abonede ~15 bin satır) — tam tarama + sıralama küçük. CRM bu tabloya YAZMAZ.

const STORE_SUBSCRIPTION_COLUMNS =
  "id, user_id, claimed_user_id, platform, product_id, status, current_period_end, auto_renew, environment, created_at, updated_at, store_synced_at";

/** 421 sütunu yoksa anlaşılır 503 (ekranda "henüz kurulmadı"); diğer hatalar olduğu gibi. */
function storeSchemaError(err: unknown): unknown {
  return isMissingColumn(err) ? new HttpError(503, "CONFIG_MISSING", undefined, "schema:42703") : err;
}

/** Platform + deneme ortamı + grup süzgecinin değerleri (iki sorguda aynı; hepsi `and`). */
function storeFilterSpec(q: Pick<StoreSubscriptionQuery, "platform" | "includeSandbox">, group: StoreGroupFilter) {
  const where = storeGroupWhere(group);
  return {
    platforms: q.platform === "all" ? [...STORE_PLATFORMS] : [q.platform],
    productionOnly: !q.includeSandbox,
    statuses: where.statuses ? [...where.statuses] : null,
    bound: where.bound,
  };
}

/** Dört grubun sayısı (platform + deneme süzgeciyle). */
export async function countEdorasStoreSubscriptionGroups(
  q: Pick<StoreSubscriptionQuery, "platform" | "includeSandbox">
): Promise<Record<StoreGroup, number>> {
  const db = getEdorasAdminClient();
  const count = async (group: StoreGroup): Promise<number> => {
    const f = storeFilterSpec(q, group);
    let query = db.from("individual_subscriptions").select("id", { count: "exact", head: true }).in("platform", f.platforms);
    if (f.productionOnly) query = query.eq("environment", "production");
    if (f.statuses) query = query.in("status", f.statuses);
    if (f.bound === true) query = query.not("user_id", "is", null);
    if (f.bound === false) query = query.is("user_id", null);
    const { count: n, error } = await query;
    if (error) throw storeSchemaError(dbError(error));
    return n ?? 0;
  };
  const [live, unbound, refunded, expired] = await Promise.all([
    count("live"),
    count("unbound"),
    count("refunded"),
    count("expired"),
  ]);
  return { live, unbound, refunded, expired };
}

/**
 * Bir sayfa mağaza aboneliği: EN YENİ üstte (oluşturulma anı, eşitlikte kimlik). Güncellenme anına göre sıralanmaz
 * (L8, grill HK14 20.11): sayfa gezilirken gelen bildirim satırı başa taşıyıp atlatıyor / iki kez gösteriyordu.
 */
export async function listEdorasStoreSubscriptionsPage(q: StoreSubscriptionQuery, pageSize: number): Promise<StoreSubscriptionRow[]> {
  const { from, to } = storePageRange(q.page, pageSize);
  const f = storeFilterSpec(q, q.group);
  let query = getEdorasAdminClient().from("individual_subscriptions").select(STORE_SUBSCRIPTION_COLUMNS).in("platform", f.platforms);
  if (f.productionOnly) query = query.eq("environment", "production");
  if (f.statuses) query = query.in("status", f.statuses);
  if (f.bound === true) query = query.not("user_id", "is", null);
  if (f.bound === false) query = query.is("user_id", null);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").range(from, to);
  if (error) throw storeSchemaError(dbError(error));
  return (data ?? []) as StoreSubscriptionRow[];
}

// --- Bireysel (B2C): Kullanıcı ara (G9, CG1–CG4) — SALT OKUMA; iki düğme panelin bireysel sunucusundan gider ---
//
// Tek hesap kartı için okunanlar: `profiles` (ad, telefon, e-posta), Auth (açılış + son giriş), `students` + `institutions`
// (kapsam + hesap türü), `institution_users` (silme engeli), `individual_subscriptions` (403 + 421), `individual_web_payments`
// (420 + 421), bireysel kayıt (`term_student_classes` → seviye, 416 `students.city`, 412/418 `student_referrals`, 418
// `student_signup_sources`). Eksik migration bölümü / alanı gizler, kart 500 vermez:
//   • sütun yok (42703): 416 il, 418 getiren sütunları, 421 abonelik / ödeme sütunları → temel sütunlarla yeniden okunur;
//   • tablo yok (PGRST205 / 42P01): 418 "Nereden duydun?", 420 web ödemeleri → alan yok.
// Arama satır başına sorgu atmaz: aday hesaplar (en çok 20) için olgular toplu okunur. CRM bu tablolara YAZMAZ.

/** PostgREST "tablo yok" (PGRST205) / Postgres 42P01 → dbError 503 CONFIG_MISSING; yalnız eksik migration'a düşmek için. */
function isMissingTable(err: unknown): boolean {
  return err instanceof HttpError && (err.reason === "schema:PGRST205" || err.reason === "schema:42P01");
}

/** Edoras `profiles` (+ süper yönetici bayrağı: silme engeli). */
export type EdorasLookupProfile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  is_super_admin: boolean | null;
};

const LOOKUP_PROFILE_COLUMNS = "id, full_name, phone, email, is_super_admin";
/** Aynı telefon / e-postayla en çok bu kadar hesap okunur (pratikte 1–2). */
const LOOKUP_PROFILE_LIMIT = 20;

function mergeProfiles(...lists: (EdorasLookupProfile[] | null)[]): EdorasLookupProfile[] {
  const byId = new Map<string, EdorasLookupProfile>();
  for (const list of lists) for (const row of list ?? []) if (!byId.has(row.id)) byId.set(row.id, row);
  return [...byId.values()];
}

/** Telefonla: `profiles.phone` (kanonik + eski 10 hane) ya da telefonla girişin yapay adresi (`profiles.email`). */
export async function findEdorasProfilesByPhone(variants: string[], loginEmail: string): Promise<EdorasLookupProfile[]> {
  const db = getEdorasAdminClient();
  const [byPhone, byLogin] = await Promise.all([
    db.from("profiles").select(LOOKUP_PROFILE_COLUMNS).in("phone", variants).limit(LOOKUP_PROFILE_LIMIT),
    db.from("profiles").select(LOOKUP_PROFILE_COLUMNS).eq("email", loginEmail).limit(LOOKUP_PROFILE_LIMIT),
  ]);
  if (byPhone.error) throw dbError(byPhone.error);
  if (byLogin.error) throw dbError(byLogin.error);
  return mergeProfiles(byPhone.data as EdorasLookupProfile[] | null, byLogin.data as EdorasLookupProfile[] | null);
}

/** E-postayla: `profiles.email` TAM eşleşme (küçük harf). */
export async function findEdorasProfilesByEmail(email: string): Promise<EdorasLookupProfile[]> {
  // Harf duyarsız tam eşleşme (L9): kayıttaki büyük harf aramayı kaçırmasın; joker yok (lib emailLookupFilter).
  const filter = emailLookupFilter(email);
  const base = getEdorasAdminClient().from("profiles").select(LOOKUP_PROFILE_COLUMNS);
  const { data, error } = await (filter.op === "ilike" ? base.ilike("email", filter.value) : base.eq("email", filter.value))
    .limit(LOOKUP_PROFILE_LIMIT);
  if (error) throw dbError(error);
  return (data ?? []) as EdorasLookupProfile[];
}

/** Kimlikle profil (kart, silme öncesi denetim). Yoksa null. */
export async function getEdorasLookupProfile(userId: string): Promise<EdorasLookupProfile | null> {
  const { data, error } = await getEdorasAdminClient()
    .from("profiles")
    .select(LOOKUP_PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw dbError(error);
  return (data as EdorasLookupProfile | null) ?? null;
}

export type EdorasAuthAccountInfo = { email: string | null; createdAt: string | null; lastSignInAt: string | null };

/** Giriş hesabı (Auth): adres, açılış, son giriş. Kullanıcı yoksa null; başka hata 502 (adres / kimlik loglanmaz). */
export async function getEdorasAuthAccountInfo(userId: string): Promise<EdorasAuthAccountInfo | null> {
  const { data, error } = await getEdorasAdminClient().auth.admin.getUserById(userId);
  if (error) {
    if (error.status === 404) return null;
    throw new HttpError(502, "INTERNAL", undefined, `edoras:getUser:${error.status ?? "?"}`);
  }
  if (!data.user) return null;
  return {
    email: data.user.email ?? null,
    createdAt: data.user.created_at ?? null,
    lastSignInAt: data.user.last_sign_in_at ?? null,
  };
}

export type EdorasLookupFacts = {
  students: StudentPlacementRow[];
  memberships: MembershipRow[];
  institutions: Map<string, InstitutionRef>;
  subscriptionUserIds: Set<string>;
  webPaymentUserIds: Set<string>;
};

/** Hesapların AI Koç hak sahipliği (user_id + çift abonelikte claimed_user_id). 421 yoksa yalnız user_id. */
async function listSubscriptionOwners(db: SupabaseClient, userIds: string[]): Promise<Set<string>> {
  const owners = new Set<string>();
  const ids = userIds.join(",");
  const full = await db
    .from("individual_subscriptions")
    .select("user_id, claimed_user_id")
    .or(`user_id.in.(${ids}),claimed_user_id.in.(${ids})`)
    .limit(1000);
  if (!full.error) {
    for (const row of (full.data ?? []) as { user_id: string | null; claimed_user_id: string | null }[]) {
      if (row.user_id) owners.add(row.user_id);
      if (row.claimed_user_id) owners.add(row.claimed_user_id);
    }
    return owners;
  }
  const err = dbError(full.error);
  if (!isMissingColumn(err)) throw err;
  const base = await db.from("individual_subscriptions").select("user_id").in("user_id", userIds).limit(1000);
  if (base.error) throw dbError(base.error);
  for (const row of (base.data ?? []) as { user_id: string | null }[]) if (row.user_id) owners.add(row.user_id);
  return owners;
}

/** Web ödemesi olan hesaplar (her durum). 420 yoksa boş. */
async function listWebPaymentOwners(db: SupabaseClient, userIds: string[]): Promise<Set<string>> {
  const { data, error } = await db.from("individual_web_payments").select("user_id").in("user_id", userIds).limit(1000);
  if (error) {
    const err = dbError(error);
    if (isMissingTable(err)) return new Set();
    throw err;
  }
  return new Set(((data ?? []) as { user_id: string | null }[]).map((r) => r.user_id).filter((id): id is string => !!id));
}

/**
 * Aday hesapların (en çok 20) kapsam + silme olguları, toplu: öğrenci satırları, üyelikler, ilgili kurumların adı +
 * bireysel bayrağı, AI Koç hakkı ve web ödemesi sahipliği. Sorgu sayısı hesap sayısından bağımsız. `userIds` UUID olmalı
 * (PostgREST `or` süzgecine yazılır).
 */
export async function getEdorasLookupFacts(userIds: string[]): Promise<EdorasLookupFacts> {
  const db = getEdorasAdminClient();
  const [students, memberships, subscriptionUserIds, webPaymentUserIds] = await Promise.all([
    db.from("students").select("id, user_id, institution_id").in("user_id", userIds).limit(1000),
    db.from("institution_users").select("user_id, institution_id, role, is_active, deleted_at").in("user_id", userIds).limit(1000),
    listSubscriptionOwners(db, userIds),
    listWebPaymentOwners(db, userIds),
  ]);
  if (students.error) throw dbError(students.error);
  if (memberships.error) throw dbError(memberships.error);
  const studentRows = (students.data ?? []) as StudentPlacementRow[];
  const membershipRows = (memberships.data ?? []) as MembershipRow[];

  const institutionIds = [
    ...new Set([...studentRows, ...membershipRows].map((r) => r.institution_id).filter((id): id is string => !!id)),
  ];
  const institutions = new Map<string, InstitutionRef>();
  for (let i = 0; i < institutionIds.length; i += 200) {
    const { data, error } = await db.from("institutions").select("id, name, is_individual").in("id", institutionIds.slice(i, i + 200));
    if (error) throw dbError(error);
    for (const row of (data ?? []) as { id: string; name: string; is_individual: boolean | null }[]) {
      institutions.set(row.id, { name: row.name, isIndividual: row.is_individual === true });
    }
  }
  return { students: studentRows, memberships: membershipRows, institutions, subscriptionUserIds, webPaymentUserIds };
}

const USER_SUBSCRIPTION_COLUMNS_403 = "id, user_id, platform, product_id, status, current_period_end, created_at, updated_at";

/** Hesabın AI Koç hakları (user_id ya da claimed_user_id). 421 yoksa yalnız user_id + temel sütunlar (`storeColumns: false`). */
export async function listEdorasUserSubscriptions(userId: string): Promise<{ rows: UserSubscriptionRow[]; storeColumns: boolean }> {
  const db = getEdorasAdminClient();
  const full = await db
    .from("individual_subscriptions")
    .select(STORE_SUBSCRIPTION_COLUMNS)
    .or(`user_id.eq.${userId},claimed_user_id.eq.${userId}`)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (!full.error) return { rows: (full.data ?? []) as UserSubscriptionRow[], storeColumns: true };
  const err = dbError(full.error);
  if (!isMissingColumn(err)) throw err;
  const base = await db
    .from("individual_subscriptions")
    .select(USER_SUBSCRIPTION_COLUMNS_403)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (base.error) throw dbError(base.error);
  return { rows: (base.data ?? []) as UserSubscriptionRow[], storeColumns: false };
}

export type EdorasSubscriptionOwnerRow = { id: string; user_id: string | null; claimed_user_id: string | null; platform: string };

/** "Mağazadan yeniden çek" öncesi: aboneliğin sahibi + platformu. Yoksa null; 421 yoksa `claimed_user_id` null. */
export async function getEdorasSubscriptionOwner(subscriptionId: string): Promise<EdorasSubscriptionOwnerRow | null> {
  const db = getEdorasAdminClient();
  const full = await db
    .from("individual_subscriptions")
    .select("id, user_id, claimed_user_id, platform")
    .eq("id", subscriptionId)
    .maybeSingle();
  if (!full.error) return (full.data as EdorasSubscriptionOwnerRow | null) ?? null;
  const err = dbError(full.error);
  if (!isMissingColumn(err)) throw err;
  const base = await db.from("individual_subscriptions").select("id, user_id, platform").eq("id", subscriptionId).maybeSingle();
  if (base.error) throw dbError(base.error);
  const row = base.data as Omit<EdorasSubscriptionOwnerRow, "claimed_user_id"> | null;
  return row ? { ...row, claimed_user_id: null } : null;
}

// Tek literal (birleştirilmiş dize supabase-js'in sütun tipi çözümlemesini bozar). İkincisi 421'in devir ve 485'in iade tutarı sütunu olmadan.
const USER_WEB_PAYMENT_COLUMNS =
  "provider_order_id, product_id, months, amount_kurus, status, settle_outcome, period_end, paid_at, refunded_at, created_at, takeover_at, refunded_kurus";
const USER_WEB_PAYMENT_COLUMNS_420 =
  "provider_order_id, product_id, months, amount_kurus, status, settle_outcome, period_end, paid_at, refunded_at, created_at";

/** Hesabın web ödemeleri, en yeni üstte (420 `(user_id, created_at desc)` indeksi). 420 yoksa null; 421 yoksa devir alanı yok. */
export async function listEdorasUserWebPayments(userId: string, limit: number): Promise<UserWebPaymentRow[] | null> {
  const db = getEdorasAdminClient();
  const full = await db
    .from("individual_web_payments")
    .select(USER_WEB_PAYMENT_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!full.error) return (full.data ?? []) as UserWebPaymentRow[];
  const err = dbError(full.error);
  if (isMissingTable(err)) return null;
  if (!isMissingColumn(err)) throw err;
  const base = await db
    .from("individual_web_payments")
    .select(USER_WEB_PAYMENT_COLUMNS_420)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (base.error) {
    const baseErr = dbError(base.error);
    if (isMissingTable(baseErr)) return null;
    throw baseErr;
  }
  return (base.data ?? []) as UserWebPaymentRow[];
}

// ⚠️ 438 (B2C görev 82, Google + Apple ile giriş) canlıya uygulanmadan `individual_social_identities` YOK → null, kartta
// bölüm gizli. Apple yenileme belirteci (şifreli) CRM'e HİÇ taşınmaz: yalnız "saklı mı" ikinci, sütunsuz bir sorguyla.
const SOCIAL_IDENTITY_COLUMNS = "provider, provider_email, created_at, last_used_at";

export async function listEdorasUserSocialIdentities(userId: string): Promise<UserSocialIdentityRow[] | null> {
  const db = getEdorasAdminClient();
  const [rows, withToken] = await Promise.all([
    db.from("individual_social_identities").select(SOCIAL_IDENTITY_COLUMNS).eq("user_id", userId),
    db
      .from("individual_social_identities")
      .select("provider")
      .eq("user_id", userId)
      .not("apple_refresh_token", "is", null),
  ]);
  for (const result of [rows, withToken]) {
    if (!result.error) continue;
    const err = dbError(result.error);
    if (isMissingTable(err)) return null;
    throw err;
  }
  const stored = new Set((withToken.data ?? []).map((row) => (row as { provider: string }).provider));
  return ((rows.data ?? []) as Omit<UserSocialIdentityRow, "apple_token_stored">[]).map((row) => ({
    ...row,
    apple_token_stored: stored.has(row.provider),
  }));
}

export type EdorasIndividualRecordRaw = {
  gradeLevel: number | null;
  /** 416 yoksa `undefined`. */
  city: string | null | undefined;
  referral: ReferralRow | null;
  /** 418 yoksa `undefined`. */
  heardFrom: string | null | undefined;
};

/**
 * Bireysel öğrenci satırının kayıt bilgisi (ham): seviye (dönem sınıfından — etkin dönem önce, yoksa en yeni; seviye
 * öğrencide tutulmaz), 416 il, 412/418 getiren, 418 "Nereden duydun?". Eksik migration'ın alanı `undefined` döner.
 */
export async function getEdorasIndividualRecordRaw(studentId: string): Promise<EdorasIndividualRecordRaw> {
  const db = getEdorasAdminClient();
  type GradeRef = { grade_level: number | null };
  type TermRef = { is_active: boolean | null };
  type PlacementRow = { created_at: string; classes: GradeRef | GradeRef[] | null; academic_terms: TermRef | TermRef[] | null };
  const [placements, city, referral, heard] = await Promise.all([
    db
      .from("term_student_classes")
      .select("created_at, classes(grade_level), academic_terms(is_active)")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(10),
    db.from("students").select("city").eq("id", studentId).maybeSingle(),
    db
      .from("student_referrals")
      .select("source, tutor_institution_id, institution_id, campaign_code_id")
      .eq("student_id", studentId)
      .maybeSingle(),
    db.from("student_signup_sources").select("heard_from").eq("student_id", studentId).maybeSingle(),
  ]);
  // Seviye yalnız gösterim: dönem sınıfı okunamazsa (gömme ilişkisi vb.) kart açılır, seviye boş kalır.
  if (placements.error) console.error(`[edoras] seviye okunamadı (${dbError(placements.error).reason})`);
  const rows = placements.error ? [] : ((placements.data ?? []) as unknown as PlacementRow[]);
  const current = rows.find((r) => single(r.academic_terms)?.is_active === true) ?? rows[0];
  const gradeLevel = current ? (single(current.classes)?.grade_level ?? null) : null;

  let cityValue: string | null | undefined;
  if (city.error) {
    const err = dbError(city.error);
    if (!isMissingColumn(err)) throw err;
    cityValue = undefined;
  } else {
    cityValue = (city.data as { city: string | null } | null)?.city ?? null;
  }

  let referralRow: ReferralRow | null;
  if (referral.error) {
    const err = dbError(referral.error);
    if (!isMissingColumn(err)) throw err;
    // 418 öncesi: yalnız öğretmen daveti (412).
    const base = await db.from("student_referrals").select("source, tutor_institution_id").eq("student_id", studentId).maybeSingle();
    if (base.error) throw dbError(base.error);
    referralRow = (base.data as ReferralRow | null) ?? null;
  } else {
    referralRow = (referral.data as ReferralRow | null) ?? null;
  }

  let heardFrom: string | null | undefined;
  if (heard.error) {
    const err = dbError(heard.error);
    if (!isMissingTable(err)) throw err;
    heardFrom = undefined;
  } else {
    heardFrom = (heard.data as { heard_from: string } | null)?.heard_from ?? null;
  }
  return { gradeLevel, city: cityValue, referral: referralRow, heardFrom };
}

// --- Bireysel (B2C): AI Koç hediyesi ELLE (Edoras migration 440, 27.11) ---
//
// ⚠️ 440 uygulanmadan `individual_gift_events` ve iki işlev YOK → okumada alan yok (geçmiş gizli), yazmada PGRST202 /
// 42883 → CONFIG_MISSING (503, "henüz kurulmadı"). Yazma YALNIZ bu iki işlev (satırları CRM yazmaz); kilit + ücretli
// paket denetimi + defter satırı panelde aynı işlemde.

const USER_GIFT_EVENT_COLUMNS = "id, subscription_id, kind, days, note, actor, outcome, period_end_after, created_at";

/** Kartın "Hediye geçmişi": en yeni üstte. 440 yoksa null. */
export async function listEdorasUserGiftEvents(userId: string, limit: number): Promise<UserGiftEventRow[] | null> {
  const { data, error } = await getEdorasAdminClient()
    .from("individual_gift_events")
    .select(USER_GIFT_EVENT_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!error) return (data ?? []) as UserGiftEventRow[];
  const err = dbError(error);
  if (isMissingTable(err)) return null;
  throw err;
}

/** "Hediye ver": ham jsonb döner (lib/domain/individual/gifts.ts → parseGiftGrantResult). */
export async function grantEdorasGift(userId: string, days: number, note: string, actor: string): Promise<unknown> {
  const { data, error } = await getEdorasAdminClient().rpc("individual_crm_grant_gift", {
    p_user_id: userId,
    p_days: days,
    p_note: note,
    p_actor: actor,
  });
  if (error) throw dbError(error);
  return data;
}

/** "Geri al": ham jsonb döner (parseGiftRevokeResult). */
export async function revokeEdorasGift(userId: string, subscriptionId: string, note: string, actor: string): Promise<unknown> {
  const { data, error } = await getEdorasAdminClient().rpc("individual_crm_revoke_gift", {
    p_user_id: userId,
    p_subscription_id: subscriptionId,
    p_note: note,
    p_actor: actor,
  });
  if (error) throw dbError(error);
  return data;
}

// ─── "Kurum öder" AI Koç (Edoras 448, B2C görev 92) — SALT OKUMA ───
//
// ⚠️ 448 canlıya uygulanmadan `school_ai_coach_months` YOK → PGRST205 / 42P01 → dbError 503 CONFIG_MISSING → ekran
// "henüz kurulmadı". Defter satırını yalnız panel yazar (tetikleyici + gece işi `school_ai_coach_record_month`); CRM yazmaz.
// Okuma sırası: önce defter (tablo yoksa 503 oradan gelir), sonra ad + modül durumu.

/** Ayın defter satırları (kurum, öğrenci). `month` = ayın ilk günü ("2026-11-01"). Sayfa sayfa (1000 satır sınırı). */
export async function listEdorasSchoolAiCoachMonthRows(monthDate: string): Promise<SchoolAiCoachMonthRow[]> {
  const db = getEdorasAdminClient();
  return fetchAll<SchoolAiCoachMonthRow>((a, b) =>
    db.from("school_ai_coach_months").select("institution_id, student_id").eq("month", monthDate).order("id").range(a, b)
  );
}

/** Kurumların `ai_coach_school` satırları + katalog varsayılanı (satır yoksa geçerli olan). 200'erli parçalar. */
export async function getEdorasSchoolAiCoachModuleStates(
  institutionIds: string[]
): Promise<{ defaultEnabled: boolean; rows: SchoolAiCoachModuleRow[] }> {
  const db = getEdorasAdminClient();
  const { data: catalog, error: catalogError } = await db
    .from("panel_modules")
    .select("default_enabled")
    .eq("key", SCHOOL_AI_COACH_MODULE_KEY)
    .maybeSingle();
  if (catalogError) throw dbError(catalogError);
  const rows: SchoolAiCoachModuleRow[] = [];
  for (let i = 0; i < institutionIds.length; i += 200) {
    const { data, error } = await db
      .from("institution_panel_modules")
      .select("institution_id, enabled")
      .eq("module_key", SCHOOL_AI_COACH_MODULE_KEY)
      .in("institution_id", institutionIds.slice(i, i + 200));
    if (error) throw dbError(error);
    rows.push(...((data ?? []) as SchoolAiCoachModuleRow[]));
  }
  return { defaultEnabled: (catalog as { default_enabled: boolean | null } | null)?.default_enabled === true, rows };
}

// --- Bireysel (B2C): Günlük rapor (`person_events` 432/511 + `individual_subscriptions`) — SALT OKUMA ---
//
// Kurallar lib/domain/individual/daily-report.ts. E-posta yalnız deneme hesabını ayırmak için okunur, yanıta girmez.

/** Olaylar, İstanbul günü ∈ [from, to] (uçlar dahil). */
export async function listEdorasPersonEventsBetween(from: string, to: string): Promise<PersonEventRow[]> {
  const db = getEdorasAdminClient();
  return fetchAll<PersonEventRow>((a, b) =>
    db.from("person_events").select("user_id, event, method, day").gte("day", from).lte("day", to).order("day").order("id").range(a, b)
  );
}

export async function listEdorasSignupEventsOn(day: string): Promise<{ user_id: string; method: string | null; occurred_at: string }[]> {
  const db = getEdorasAdminClient();
  return fetchAll<{ user_id: string; method: string | null; occurred_at: string }>((a, b) =>
    db
      .from("person_events")
      .select("user_id, method, occurred_at")
      .eq("event", "signup")
      .eq("day", day)
      .order("occurred_at", { ascending: false })
      .order("id")
      .range(a, b)
  );
}

/** Açılan AI Koç satırları, `created_at` ∈ [start, end). */
export async function listEdorasCoachStartsBetween(start: string, end: string): Promise<CoachStartRow[]> {
  const db = getEdorasAdminClient();
  return fetchAll<CoachStartRow>((a, b) =>
    db
      .from("individual_subscriptions")
      .select("user_id, platform, environment, created_at")
      .in("platform", [...COACH_START_PLATFORMS])
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at")
      .order("id")
      .range(a, b)
  );
}

/** Büyüme hunisi: AI Koç satırları ödeme kuralına yeten sütunlarla, `created_at` ∈ [start, end). */
export async function listEdorasCoachSubscriptionsBetween(start: string, end: string): Promise<CoachSubscriptionRow[]> {
  const db = getEdorasAdminClient();
  return fetchAll<CoachSubscriptionRow>((a, b) =>
    db
      .from("individual_subscriptions")
      .select("user_id, platform, environment, created_at, product_id, status, current_period_end")
      .in("platform", [...COACH_START_PLATFORMS])
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at")
      .order("id")
      .range(a, b)
  );
}

/**
 * Hesap kimliği → kaynağı (418 "Nereden duydun?" + 527 Play yükleme kaynağı). Ad, telefon ve e-posta seçilmez. 527
 * uygulanmadıysa tablo yoktur: kaynak "Nereden duydun?"dan ibaret kalır, `installSourcesReady` false döner.
 */
export async function getEdorasSignupOrigins(
  userIds: string[]
): Promise<{ origins: Map<string, SignupOrigin>; installSourcesReady: boolean }> {
  const origins = new Map<string, SignupOrigin>();
  const db = getEdorasAdminClient();
  let installSourcesReady = true;
  for (let i = 0; i < userIds.length; i += 200) {
    const students = await db.from("students").select("id, user_id").in("user_id", userIds.slice(i, i + 200));
    if (students.error) throw dbError(students.error);
    const owners = new Map(((students.data ?? []) as { id: string; user_id: string }[]).map((s) => [s.id, s.user_id]));
    if (owners.size === 0) continue;
    const ids = [...owners.keys()];
    const [heard, installs] = await Promise.all([
      db.from("student_signup_sources").select("student_id, heard_from").in("student_id", ids),
      installSourcesReady ? db.from("student_install_sources").select("student_id, source, tag").in("student_id", ids) : null,
    ]);
    const originOf = (studentId: string): SignupOrigin => {
      const userId = owners.get(studentId) as string;
      const origin = origins.get(userId) ?? { installSource: null, tag: null, heardFrom: null };
      origins.set(userId, origin);
      return origin;
    };
    if (heard.error) throw dbError(heard.error);
    for (const h of (heard.data ?? []) as { student_id: string; heard_from: string }[]) {
      if (isHeardFrom(h.heard_from)) originOf(h.student_id).heardFrom = h.heard_from;
    }
    if (installs?.error) {
      const error = dbError(installs.error);
      if (!isMissingTable(error)) throw error;
      installSourcesReady = false;
    }
    for (const s of (installs?.data ?? []) as { student_id: string; source: string; tag: string | null }[]) {
      Object.assign(originOf(s.student_id), { installSource: s.source, tag: s.tag });
    }
  }
  return { origins, installSourcesReady };
}

/** Mağazanın deneme ortamında alım yapmış hesaplar (yalnız deneme hesapları yapabilir). */
export async function listEdorasSandboxUserIds(): Promise<string[]> {
  const db = getEdorasAdminClient();
  const rows = await fetchAll<{ user_id: string | null }>((a, b) =>
    db.from("individual_subscriptions").select("user_id").eq("environment", "sandbox").order("id").range(a, b)
  );
  return rows.flatMap((r) => (r.user_id ? [r.user_id] : []));
}

export async function getEdorasProfileEmails(userIds: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const db = getEdorasAdminClient();
  for (let i = 0; i < userIds.length; i += 200) {
    const { data, error } = await db.from("profiles").select("id, email").in("id", userIds.slice(i, i + 200));
    if (error) throw dbError(error);
    for (const r of (data ?? []) as { id: string; email: string | null }[]) out.set(r.id, r.email);
  }
  return out;
}

export type DailySignupStudentRow = {
  full_name: string | null;
  city: string | null;
  grade_level: number | null;
  academic_field: string | null;
  heard_from: string | null;
};

/** Hesap kimliği → öğrenci bilgisi + "Nereden duydun?" yanıtı. 200'erli parçalar. */
export async function getEdorasDailySignupStudents(userIds: string[]): Promise<Map<string, DailySignupStudentRow>> {
  const out = new Map<string, DailySignupStudentRow>();
  const db = getEdorasAdminClient();
  for (let i = 0; i < userIds.length; i += 200) {
    const { data, error } = await db
      .from("students")
      .select("id, user_id, full_name, city, grade_level, academic_field")
      .in("user_id", userIds.slice(i, i + 200));
    if (error) throw dbError(error);
    const rows = (data ?? []) as (Omit<DailySignupStudentRow, "heard_from"> & { id: string; user_id: string })[];
    const heard = new Map<string, string>();
    if (rows.length > 0) {
      const res = await db.from("student_signup_sources").select("student_id, heard_from").in("student_id", rows.map((r) => r.id));
      if (res.error) throw dbError(res.error);
      for (const h of (res.data ?? []) as { student_id: string; heard_from: string }[]) heard.set(h.student_id, h.heard_from);
    }
    for (const { id, user_id, ...rest } of rows) out.set(user_id, { ...rest, heard_from: heard.get(id) ?? out.get(user_id)?.heard_from ?? null });
  }
  return out;
}
