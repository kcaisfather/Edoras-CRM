import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getEdorasAdminClient } from "@/lib/supabase/server";
import { HttpError, dbError } from "@/lib/api/server";
import type { AcademicPeriod } from "@/lib/domain/institutions/rules";
import {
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
 * `profiles.is_active` — yalnız role='admin' üyeliği olan kullanıcıda, kurallar lib/domain/institutions/edoras-accounts.ts).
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

  const { error } = await db
    .from("institution_panel_modules")
    .upsert(
      { institution_id: institutionId, module_key: key, enabled, updated_by: updatedBy },
      { onConflict: "institution_id,module_key" }
    );
  if (error) throw dbError(error);
  return getEdorasPanelModules(institutionId);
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
  /** Boş = kazanımı güvenle eşleşmeyen AIG sorusu; o zaman `topic_id` dolu gelir (`AIG_TOPIC_MAP`). */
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
