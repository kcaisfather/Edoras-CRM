import "server-only";

import { randomInt } from "node:crypto";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { EDORAS_PANEL_URL } from "@/lib/env";
import { HttpError, dbError, type StaffContext } from "@/lib/api/server";
import { billingProfileCompleteness } from "@/lib/domain/institutions/billing-profile";
import {
  generateTemporaryPassword,
  initialAcademicPeriod,
  isBillingComplete,
  licenseEndDate,
  todayIso,
} from "@/lib/domain/institutions/rules";
import { demoLengthDays, isValidDemoEnd, saleDemoEndDate } from "@/lib/domain/institutions/demo-duration";
import {
  toBilling,
  toBillingProfile,
  toContact,
  toPayment,
  type BillingInput,
  type ContactInput,
  type ConvertInput,
  type DemoAccountInput,
  type DemoEditInput,
  type EnrollInput,
  type LicenseEditInput,
  type NewDemoInput,
  type PaymentInput,
  type RenewInput,
} from "@/lib/domain/institutions/schemas";
import { resolveLicensePricing, type LicensePriceFields, type LicensePricing } from "@/lib/domain/institutions/pricing";
import type {
  BillingProfile,
  BillingType,
  CrmRecord,
  DemoCredentials,
  InstitutionDetail,
  InstitutionListItem,
  License,
  LicensePricingSettings,
  Payment,
  PaymentMethod,
} from "@/lib/domain/institutions/types";
import { recordAudit } from "./audit";
import { createCompensator } from "./compensation";
import { internalInstitutionIds } from "./internal-institutions";
import {
  createEdorasDemo,
  fetchAll,
  getEdorasInstitution,
  getEdorasInstitutionExtras,
  isEdorasEmailTaken,
  isEdorasInstitutionNameTaken,
  listEdorasInstitutions,
  openEdorasDemoModules,
  type EdorasInstitution,
} from "./edoras";

/**
 * Kurum servisi — iki veritabanını birleştirir: kurumlar Edoras'tan (lib/server/edoras.ts), CRM kaydı,
 * lisans ve ödeme CRM projesinden (getSupabaseAdminClient). CRM kaydı olup Edoras'ta bulunmayan kurum
 * (silinmiş) listeden düşmez: mali kayıt kaybolmasın diye "Edoras'ta yok" olarak görünür.
 */

// --- CRM satırları ------------------------------------------------------------------------------

export const CRM_COLUMNS =
  "institution_id, institution_name, status, contact_name, contact_phone, contact_email, address, tc_no, tax_no, billing_type, legal_name, tax_office, billing_city, billing_district, postal_code, billing_email, e_invoice_registered, demo_started_at, demo_ends_at, converted_at, created_at";

export interface CrmRow {
  institution_id: string;
  institution_name: string;
  status: "DEMO" | "UCRETLI";
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  address: string | null;
  tc_no: string | null;
  tax_no: string | null;
  billing_type: BillingType | null;
  legal_name: string | null;
  tax_office: string | null;
  billing_city: string | null;
  billing_district: string | null;
  postal_code: string | null;
  billing_email: string | null;
  e_invoice_registered: boolean | null;
  demo_started_at: string | null;
  demo_ends_at: string | null;
  converted_at: string | null;
  created_at: string;
}

/** Fatura profili (adres + kimlik + genişletilmiş alanlar); yalnız ADMIN'e verilir. */
export function toProfile(row: CrmRow): BillingProfile {
  return {
    address: row.address,
    tcNo: row.tc_no,
    taxNo: row.tax_no,
    billingType: row.billing_type,
    legalName: row.legal_name,
    taxOffice: row.tax_office,
    city: row.billing_city,
    district: row.billing_district,
    postalCode: row.postal_code,
    email: row.billing_email,
    eInvoiceRegistered: row.e_invoice_registered,
  };
}

function toCrmRecord(row: CrmRow): CrmRecord {
  return {
    status: row.status,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    demoStartedAt: row.demo_started_at,
    demoEndsAt: row.demo_ends_at,
    convertedAt: row.converted_at,
    billingComplete: isBillingComplete({ address: row.address, tcNo: row.tc_no, taxNo: row.tax_no }),
    billingProfileComplete: billingProfileCompleteness(toProfile(row)).complete,
  };
}

function toListItem(
  inst: EdorasInstitution | null,
  crm: CrmRow | null,
  licenseEndsOn: string | null,
  isInternal = false
): InstitutionListItem {
  if (inst) {
    return { ...inst, missingInEdoras: false, isInternal, crm: crm ? toCrmRecord(crm) : null, licenseEndsOn };
  }
  // Edoras'ta yok: yalnız CRM kaydından (kayıt anındaki ad).
  const row = crm as CrmRow;
  return {
    id: row.institution_id,
    name: row.institution_name,
    program: null,
    isActive: false,
    missingInEdoras: true,
    isInternal,
    createdAt: null,
    crm: toCrmRecord(row),
    licenseEndsOn,
  };
}

function latestEndByInstitution(rows: { institution_id: string; ends_on: string }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const r of rows) {
    const current = map.get(r.institution_id);
    if (!current || r.ends_on > current) map.set(r.institution_id, r.ends_on);
  }
  return map;
}

// --- Okuma --------------------------------------------------------------------------------------

export async function listInstitutions(): Promise<InstitutionListItem[]> {
  const crmDb = getSupabaseAdminClient();
  const [institutions, crm, licenses, internal] = await Promise.all([
    listEdorasInstitutions(),
    fetchAll<CrmRow>((a, b) => crmDb.from("crm_institutions").select(CRM_COLUMNS).order("institution_id").range(a, b)),
    fetchAll<{ institution_id: string; ends_on: string }>((a, b) =>
      crmDb.from("crm_licenses").select("institution_id, ends_on").order("id").range(a, b)
    ),
    internalInstitutionIds(),
  ]);
  const crmById = new Map(crm.map((r) => [r.institution_id, r]));
  const licenseEnd = latestEndByInstitution(licenses);
  const items = institutions.map((inst) =>
    toListItem(inst, crmById.get(inst.id) ?? null, licenseEnd.get(inst.id) ?? null, internal.has(inst.id))
  );
  const known = new Set(institutions.map((i) => i.id));
  for (const row of crm) {
    if (!known.has(row.institution_id)) {
      items.push(toListItem(null, row, licenseEnd.get(row.institution_id) ?? null, internal.has(row.institution_id)));
    }
  }
  return items;
}

type LicenseRow = {
  id: string;
  starts_on: string;
  ends_on: string;
  price: number | string;
  list_price: number | string | null;
  discount_percent: number | string | null;
  note: string | null;
  created_at: string;
};

const LICENSE_COLUMNS = "id, starts_on, ends_on, price, list_price, discount_percent, note, created_at";
const numOrNull = (v: number | string | null) => (v == null ? null : Number(v));
type PaymentRow = {
  id: string;
  license_id: string | null;
  amount: number | string;
  paid_on: string;
  method: PaymentMethod;
  note: string | null;
  created_at: string;
};

export async function getInstitutionDetail(id: string, staff: StaffContext): Promise<InstitutionDetail> {
  const crmDb = getSupabaseAdminClient();
  const financial = staff.role === "ADMIN";

  const [inst, crm, licenses, payments, internal] = await Promise.all([
    getEdorasInstitution(id),
    crmDb.from("crm_institutions").select(CRM_COLUMNS).eq("institution_id", id).maybeSingle(),
    crmDb
      .from("crm_licenses")
      .select(LICENSE_COLUMNS)
      .eq("institution_id", id)
      .order("starts_on", { ascending: false }),
    financial
      ? crmDb
          .from("crm_payments")
          .select("id, license_id, amount, paid_on, method, note, created_at")
          .eq("institution_id", id)
          .order("paid_on", { ascending: false })
      : Promise.resolve({ data: null, error: null }),
    internalInstitutionIds(),
  ]);
  for (const r of [crm, licenses, payments]) if (r.error) throw dbError(r.error);
  const crmRow = (crm.data as CrmRow | null) ?? null;
  if (!inst && !crmRow) throw new HttpError(404, "NOT_FOUND");

  const extras = inst ? await getEdorasInstitutionExtras(id) : { admins: [], usage: { students: 0, teachers: 0, classes: 0 } };

  const licenseList: License[] = ((licenses.data ?? []) as LicenseRow[]).map((l) => ({
    id: l.id,
    startsOn: l.starts_on,
    endsOn: l.ends_on,
    price: financial ? Number(l.price) : null,
    listPrice: financial ? numOrNull(l.list_price) : null,
    discountPercent: financial ? numOrNull(l.discount_percent) : null,
    note: l.note,
    createdAt: l.created_at,
  }));
  const paymentList: Payment[] | null = payments.data
    ? (payments.data as PaymentRow[]).map((p) => ({
        id: p.id,
        licenseId: p.license_id,
        amount: Number(p.amount),
        paidOn: p.paid_on,
        method: p.method,
        note: p.note,
        createdAt: p.created_at,
      }))
    : null;

  const latestEnd = licenseList.reduce<string | null>((max, l) => (!max || l.endsOn > max ? l.endsOn : max), null);
  return {
    ...toListItem(inst, crmRow, latestEnd, internal.has(id)),
    billing: financial && crmRow ? toProfile(crmRow) : null,
    licenses: licenseList,
    payments: paymentList,
    ...extras,
  };
}

// --- Yazma --------------------------------------------------------------------------------------

function enrollParams(
  institutionId: string,
  institutionName: string,
  input: Pick<EnrollInput, "status" | "contactName" | "contactPhone" | "contactEmail"> & Partial<EnrollInput>,
  staff: StaffContext,
  /** UCRETLI kayıtta lisans bedeli (resolvePricing). */
  pricing: LicensePricing | null = null
) {
  const contact = toContact(input);
  const paid = input.status === "UCRETLI";
  const billing = paid ? toBilling(input as EnrollInput) : { address: null, tcNo: null, taxNo: null };
  return {
    p_institution_id: institutionId,
    p_institution_name: institutionName,
    p_status: input.status,
    p_contact_name: contact.contactName,
    p_contact_phone: contact.contactPhone,
    p_contact_email: contact.contactEmail,
    p_address: billing.address,
    p_tc_no: billing.tcNo,
    p_tax_no: billing.taxNo,
    p_demo_starts_on: paid ? null : (input.demoStartsOn ?? null),
    // Süre kurum bazlı: bitişi çağıran verir; yoksa veritabanı reddeder (CRM_DEMO_END_REQUIRED — hazır süre yok).
    p_demo_ends_on: paid ? null : (input.demoEndsOn ?? null),
    p_license_starts_on: paid ? ((input as EnrollInput).licenseStartsOn ?? null) : null,
    p_license_price: paid ? (pricing?.price ?? null) : null,
    p_created_by: staff.userId,
  };
}

/**
 * Demo kurum açar. Sıra: (Edoras) kurum → aktif yıl/dönem → kurum yöneticisi → üyelik → modüller, sonra (CRM)
 * DEMO kaydı (bugünden seçilen bitişe; süre kurum bazlı, hazır süre yok — demo-duration.ts). İki veritabanı arasında
 * transaction olmadığından her adım geri alma işini kaydeder; CRM kaydı dahil herhangi bir adım patlarsa Edoras'ta
 * açılanların hepsi silinir. Geçici şifre yalnız bu yanıtta döner, hiçbir yerde saklanmaz.
 *
 * `afterEnroll`: CRM kaydından sonra aynı geri alma zincirinde çalışan ek adım (ör. adayı yeni kuruma
 * bağlamak — lib/server/crm-leads.ts). Patlarsa CRM kaydı ve Edoras'ta açılanlar da geri alınır.
 */
export async function createDemoInstitution(
  input: NewDemoInput | DemoAccountInput,
  staff: StaffContext,
  options: {
    afterEnroll?: (institutionId: string) => Promise<void>;
    /**
     * Satışla açılan hesap (lib/server/crm-leads.ts recordLeadSale): `afterEnroll`'daki crm_record_lead_sale aynı
     * zincirde ücretliye geçirir. Demo süresi seçilmez → teknik bitiş `saleDemoEndDate` (yalnız geçmiş kalır); işlem
     * kaydı PAID_ACCOUNT_CREATED.
     */
    sale?: boolean;
  } = {}
): Promise<DemoCredentials> {
  const contact = toContact(input);
  const name = input.institutionName.trim().replace(/\s+/g, " ");
  const today = todayIso();
  const demoEndsOn = options.sale ? saleDemoEndDate(today) : "demoEndsOn" in input ? input.demoEndsOn : null;
  // Şema zaten denetler (bitiş > bugün); gece yarısı geçişinde Edoras'a boşuna yazılmasın diye burada da.
  if (!isValidDemoEnd(today, demoEndsOn)) throw new HttpError(400, "DEMO_INVALID");

  if (await isEdorasInstitutionNameTaken(name)) throw new HttpError(409, "INSTITUTION_NAME_TAKEN");
  if (await isEdorasEmailTaken(contact.contactEmail)) throw new HttpError(409, "EMAIL_TAKEN");

  const password = generateTemporaryPassword((max) => randomInt(max));
  const compensator = createCompensator();
  try {
    const { institutionId } = await createEdorasDemo(
      {
        institutionName: name,
        program: input.program,
        adminName: contact.contactName,
        adminEmail: contact.contactEmail,
        password,
        period: initialAcademicPeriod(today),
      },
      compensator
    );

    // Demo bütün modülleri açık görsün; satışla açılan hesapta modüller satılana göre elle açılır.
    const openedModules = options.sale
      ? []
      : await openEdorasDemoModules(institutionId, `crm:${staff.fullName?.trim() || staff.userId}`, compensator);

    const crmDb = getSupabaseAdminClient();
    const { error } = await crmDb.rpc(
      "crm_enroll_institution",
      enrollParams(institutionId, name, { ...input, status: "DEMO", demoStartsOn: today, demoEndsOn }, staff)
    );
    if (error) throw dbError(error);
    // Yeni demonun lisansı/ödemesi yok: sonraki bir adım patlarsa CRM kaydı da silinebilir.
    compensator.push("crm:enroll", async () => {
      const { error: undoError } = await crmDb.from("crm_institutions").delete().eq("institution_id", institutionId);
      if (undoError) throw undoError;
    });

    if (options.afterEnroll) await options.afterEnroll(institutionId);

    await recordAudit(staff, {
      action: options.sale ? "PAID_ACCOUNT_CREATED" : "DEMO_CREATED",
      entityType: "institution",
      entityId: institutionId,
      entityLabel: name,
      // Satışta demo tarihi teknik (hesap ücretli açıldı) → yazılmaz.
      details: options.sale
        ? { program: input.program }
        : { program: input.program, demoEndsAt: demoEndsOn, demoDays: demoLengthDays(today, demoEndsOn), openedModules: openedModules.length },
    });
    return {
      institutionId,
      loginEmail: contact.contactEmail,
      temporaryPassword: password,
      demoEndsAt: demoEndsOn,
      panelUrl: EDORAS_PANEL_URL,
    };
  } catch (err) {
    const failed = await compensator.rollback();
    if (failed.length) console.error(`[api] demo geri alınamadı, elle temizlenmeli: ${failed.join(", ")}`);
    throw err;
  }
}

// --- Lisans fiyatı ------------------------------------------------------------------------------

/** Ayarlar → lisans liste fiyatı (crm_license_pricing, tek satır). */
export async function getLicensePricing(): Promise<LicensePricingSettings> {
  const { data, error } = await getSupabaseAdminClient().from("crm_license_pricing").select("list_price, updated_at").eq("id", 1).maybeSingle();
  if (error) throw dbError(error);
  return { listPrice: numOrNull((data?.list_price as number | string | null) ?? null), updatedAt: (data?.updated_at as string | null) ?? null };
}

export async function updateLicenseListPrice(listPrice: number, staff: StaffContext): Promise<LicensePricingSettings> {
  const before = await getLicensePricing();
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_license_pricing")
    .update({ list_price: listPrice, updated_by: staff.userId })
    .eq("id", 1)
    .select("list_price, updated_at")
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(503, "CONFIG_MISSING", undefined, "license_pricing:row");
  await recordAudit(staff, {
    action: "LICENSE_PRICING_UPDATED",
    entityType: "license_pricing",
    entityId: "1",
    details: { before: before.listPrice, after: listPrice },
  });
  return { listPrice: Number(data.list_price), updatedAt: data.updated_at as string };
}

/**
 * Formdaki bedel → yazılacak fiyat. Yüzde modunda `listPrice` verilmezse Ayarlar'daki liste fiyatı kullanılır;
 * liste tanımlı değilse 422 LIST_PRICE_MISSING (panel bu durumda elle bedel ister).
 */
async function resolvePricing(input: LicensePriceFields, listPrice?: number | null): Promise<LicensePricing> {
  const list = input.licensePriceManual ? null : (listPrice ?? (await getLicensePricing()).listPrice);
  if (!input.licensePriceManual && list == null) throw new HttpError(422, "LIST_PRICE_MISSING");
  const pricing = resolveLicensePricing(input, list);
  if (!pricing) throw new HttpError(400, "VALIDATION");
  return pricing;
}

/**
 * Yeni açılan lisansa liste fiyatı / indirim etiketini yazar (bedel RPC'de zaten doğru). RPC imzaları değişmesin diye
 * ayrı adım; yazılamazsa satış geçerli kalır, yalnız indirim etiketi eksik olur → loga düşer, işlem bozulmaz.
 */
async function tagLicensePricing(licenseId: string | null, pricing: LicensePricing): Promise<void> {
  if (!licenseId || pricing.discountPercent == null) return;
  const { error } = await getSupabaseAdminClient()
    .from("crm_licenses")
    .update({ list_price: pricing.listPrice, discount_percent: pricing.discountPercent })
    .eq("id", licenseId);
  if (error) console.error(`[api] lisans indirim etiketi yazılamadı: ${licenseId} (${error.code ?? "?"})`);
}

function pricingDetails(p: LicensePricing) {
  return { price: p.price, listPrice: p.listPrice, discountPercent: p.discountPercent };
}

/** CRM öncesinden kalan kurumu kayda alır: DEMO (başlangıç + seçilen bitiş) ya da — yalnız ADMIN — UCRETLI. */
export async function enrollInstitution(id: string, input: EnrollInput, staff: StaffContext): Promise<void> {
  if (input.status === "UCRETLI" && staff.role !== "ADMIN") throw new HttpError(403, "FORBIDDEN");
  const inst = await getEdorasInstitution(id);
  if (!inst) throw new HttpError(404, "NOT_FOUND");
  const pricing = input.status === "UCRETLI" ? await resolvePricing(input) : null;
  const crmDb = getSupabaseAdminClient();
  const { error } = await crmDb.rpc("crm_enroll_institution", enrollParams(id, inst.name, input, staff, pricing));
  if (error) throw dbError(error);
  if (pricing) {
    // Yeni kayıtta kurumun tek lisansı budur.
    const { data } = await crmDb.from("crm_licenses").select("id").eq("institution_id", id).maybeSingle();
    await tagLicensePricing((data?.id as string | undefined) ?? null, pricing);
  }
  await recordAudit(staff, {
    action: "INSTITUTION_ENROLLED",
    entityType: "institution",
    entityId: id,
    entityLabel: inst.name,
    details: {
      status: input.status,
      ...(input.status === "DEMO" ? { demoStartsOn: input.demoStartsOn, demoEndsAt: input.demoEndsOn } : {}),
      ...(pricing ? pricingDetails(pricing) : {}),
    },
  });
}

/** Demo → ücretli: fatura bilgisi + 1 yıllık lisans (+ isteğe bağlı ilk ödeme), tek transaction. */
export async function convertToPaid(id: string, input: ConvertInput, staff: StaffContext): Promise<void> {
  const billing = toBilling(input);
  const pricing = await resolvePricing(input);
  const payment = input.withPayment ? toPayment(input) : null;
  const { data: licenseId, error } = await getSupabaseAdminClient().rpc("crm_convert_to_paid", {
    p_institution_id: id,
    p_address: billing.address,
    p_tc_no: billing.tcNo,
    p_tax_no: billing.taxNo,
    p_license_starts_on: input.licenseStartsOn,
    p_license_price: pricing.price,
    p_payment_amount: payment?.amount ?? null,
    p_payment_method: payment?.method ?? null,
    p_paid_on: payment?.paidOn ?? null,
    p_created_by: staff.userId,
  });
  if (error) throw dbError(error);
  await tagLicensePricing((licenseId as string | null) ?? null, pricing);
  await recordAudit(staff, {
    action: "CONVERTED_TO_PAID",
    entityType: "institution",
    entityId: id,
    details: { licenseStartsOn: input.licenseStartsOn, ...pricingDetails(pricing), firstPayment: payment?.amount ?? null },
  });
}

export async function renewLicense(id: string, input: RenewInput, staff: StaffContext): Promise<void> {
  const pricing = await resolvePricing(input);
  const { data: licenseId, error } = await getSupabaseAdminClient().rpc("crm_renew_license", {
    p_institution_id: id,
    p_price: pricing.price,
    p_created_by: staff.userId,
  });
  if (error) throw dbError(error);
  await tagLicensePricing((licenseId as string | null) ?? null, pricing);
  await recordAudit(staff, { action: "LICENSE_RENEWED", entityType: "institution", entityId: id, details: pricingDetails(pricing) });
}

export async function updateContact(id: string, input: ContactInput, staff: StaffContext): Promise<void> {
  const contact = toContact(input);
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_institutions")
    .update({
      contact_name: contact.contactName,
      contact_phone: contact.contactPhone,
      contact_email: contact.contactEmail,
    })
    .eq("institution_id", id)
    .select("institution_id");
  if (error) throw dbError(error);
  if (!data?.length) throw new HttpError(404, "NOT_ENROLLED");
  await recordAudit(staff, { action: "CONTACT_UPDATED", entityType: "institution", entityId: id });
}

/**
 * Açık demonun bitişini değiştirir — yalnız ADMIN (route), uzatma da kısaltma da (kurucu kararı 2026-10-12: demo süresi
 * kurum bazlı). Kayıt yoksa 404 NOT_ENROLLED, kurum demoda değilse 409 NOT_DEMO; bitiş başlangıçtan sonra olmalı
 * (422 DEMO_INVALID; SQL crm_institutions_demo_dates_check). Bugüne ya da öncesine çekilen demo hemen bitmiş sayılır
 * (kurum kapanmaz, yalnız "Demo bitti"). İşlem kaydına önceki ve yeni bitiş yazılır.
 */
export async function updateDemoEnd(id: string, input: DemoEditInput, staff: StaffContext): Promise<void> {
  const crmDb = getSupabaseAdminClient();
  const { data: current, error: readError } = await crmDb
    .from("crm_institutions")
    .select("status, demo_started_at, demo_ends_at")
    .eq("institution_id", id)
    .maybeSingle();
  if (readError) throw dbError(readError);
  if (!current) throw new HttpError(404, "NOT_ENROLLED");
  if (current.status !== "DEMO") throw new HttpError(409, "NOT_DEMO");
  const startedAt = current.demo_started_at as string;
  const before = current.demo_ends_at as string;
  if (!isValidDemoEnd(startedAt, input.demoEndsOn)) throw new HttpError(422, "DEMO_INVALID");
  if (input.demoEndsOn === before) return;

  // status = 'DEMO' koşulu: okuma ile yazma arasında ücretliye geçtiyse geçmiş demo tarihine dokunulmaz.
  const { data, error } = await crmDb
    .from("crm_institutions")
    .update({ demo_ends_at: input.demoEndsOn })
    .eq("institution_id", id)
    .eq("status", "DEMO")
    .select("institution_id");
  if (error) throw dbError(error);
  if (!data?.length) throw new HttpError(409, "NOT_DEMO");
  await recordAudit(staff, {
    action: "DEMO_END_UPDATED",
    entityType: "institution",
    entityId: id,
    details: { demoStartedAt: startedAt, demoEndsAtBefore: before, demoEndsAt: input.demoEndsOn },
  });
}

/** Fatura profili (GET /api/institutions/{id}/billing) — yalnız ADMIN çağırır. Kayıt yoksa 404 NOT_ENROLLED. */
export async function getBilling(id: string): Promise<BillingProfile> {
  const { data, error } = await getSupabaseAdminClient().from("crm_institutions").select(CRM_COLUMNS).eq("institution_id", id).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_ENROLLED");
  return toProfile(data as CrmRow);
}

/**
 * Fatura profilini yazar (adres + kimlik + unvan / il / ilçe / e-posta / vergi dairesi). Tür kimlikten türetilir;
 * `e_invoice_registered` panelden yazılmaz. Sonuç güncel profildir.
 */
export async function updateBilling(id: string, input: BillingInput, staff: StaffContext): Promise<BillingProfile> {
  const billing = toBillingProfile(input);
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_institutions")
    .update({
      address: billing.address,
      tc_no: billing.tcNo,
      tax_no: billing.taxNo,
      billing_type: billing.billingType,
      legal_name: billing.legalName,
      tax_office: billing.taxOffice,
      billing_city: billing.city,
      billing_district: billing.district,
      postal_code: billing.postalCode,
      billing_email: billing.email,
    })
    .eq("institution_id", id)
    .select(CRM_COLUMNS);
  if (error) throw dbError(error);
  if (!data?.length) throw new HttpError(404, "NOT_ENROLLED");
  // Değerler (adres, TC/VKN, unvan, e-posta) kayda yazılmaz; yalnız fatura türü.
  await recordAudit(staff, {
    action: "BILLING_UPDATED",
    entityType: "institution",
    entityId: id,
    details: { billingType: billing.billingType },
  });
  return toProfile(data[0] as unknown as CrmRow);
}

/**
 * Ödeme kaydı. Fatura bilgisi yoksa veritabanı reddeder (CRM_BILLING_REQUIRED).
 * `context.leadId`: ödeme CRM adayının "Tahsilat ekle" penceresinden geldiyse işlem kaydına yazılır.
 */
export async function recordPayment(
  id: string,
  input: PaymentInput,
  staff: StaffContext,
  context: { leadId?: string } = {}
): Promise<void> {
  const payment = toPayment(input);
  const { error } = await getSupabaseAdminClient()
    .from("crm_payments")
    .insert({
      institution_id: id,
      license_id: input.licenseId || null,
      amount: payment.amount,
      paid_on: payment.paidOn,
      method: payment.method,
      note: input.note.trim() || null,
      created_by: staff.userId,
    });
  if (error) {
    // Kurumun CRM kaydı yoksa FK hatası gelir.
    if (error.code === "23503" && /crm_payments_institution_id_fkey/.test(error.message)) {
      throw new HttpError(404, "NOT_ENROLLED");
    }
    throw dbError(error);
  }
  await recordAudit(staff, {
    action: "PAYMENT_RECORDED",
    entityType: "institution",
    entityId: id,
    details: { amount: payment.amount, method: payment.method, paidOn: payment.paidOn, ...(context.leadId ? { leadId: context.leadId } : {}) },
  });
}

// --- Düzeltme (kayıttan sonra, yalnız ADMIN) ----------------------------------------------------

/**
 * Lisansı düzeltir: başlangıç (bitiş +1 yıl), bedel (indirim yüzdesi ya da elle) ve not. Yüzde modunda lisansın kendi
 * liste fiyatı varsa o (satış anındaki liste), yoksa Ayarlar'daki kullanılır. Faturası kesilmiş lisansın bedeli /
 * tarihleri değişmez (CRM_SALE_INVOICED); çakışma CRM_LICENSE_OVERLAP.
 */
export async function updateLicense(id: string, licenseId: string, input: LicenseEditInput, staff: StaffContext): Promise<void> {
  const crmDb = getSupabaseAdminClient();
  const { data: current, error: readError } = await crmDb
    .from("crm_licenses")
    .select("starts_on, price, list_price, discount_percent")
    .eq("id", licenseId)
    .eq("institution_id", id)
    .maybeSingle();
  if (readError) throw dbError(readError);
  if (!current) throw new HttpError(404, "NOT_FOUND");

  const pricing = await resolvePricing(input, numOrNull(current.list_price as number | string | null));
  const { error } = await crmDb
    .from("crm_licenses")
    .update({
      starts_on: input.licenseStartsOn,
      ends_on: licenseEndDate(input.licenseStartsOn),
      price: pricing.price,
      list_price: pricing.listPrice,
      discount_percent: pricing.discountPercent,
      note: input.note.trim() || null,
    })
    .eq("id", licenseId)
    .eq("institution_id", id);
  if (error) throw dbError(error);
  await recordAudit(staff, {
    action: "LICENSE_UPDATED",
    entityType: "institution",
    entityId: id,
    details: {
      licenseId,
      startsOnBefore: current.starts_on as string,
      startsOn: input.licenseStartsOn,
      priceBefore: Number(current.price),
      discountPercentBefore: numOrNull(current.discount_percent as number | string | null),
      ...pricingDetails(pricing),
    },
  });
}

/** Ödemeyi düzeltir (tutar, tarih, yöntem, lisans, not). Faturası kesilmişse CRM_SALE_INVOICED. */
export async function updatePayment(id: string, paymentId: string, input: PaymentInput, staff: StaffContext): Promise<void> {
  const payment = toPayment(input);
  const crmDb = getSupabaseAdminClient();
  const { data: before, error: readError } = await crmDb
    .from("crm_payments")
    .select("amount, paid_on, method")
    .eq("id", paymentId)
    .eq("institution_id", id)
    .maybeSingle();
  if (readError) throw dbError(readError);
  if (!before) throw new HttpError(404, "NOT_FOUND");

  const { error } = await crmDb
    .from("crm_payments")
    .update({
      amount: payment.amount,
      paid_on: payment.paidOn,
      method: payment.method,
      license_id: input.licenseId || null,
      note: input.note.trim() || null,
    })
    .eq("id", paymentId)
    .eq("institution_id", id);
  if (error) throw dbError(error);
  await recordAudit(staff, {
    action: "PAYMENT_UPDATED",
    entityType: "institution",
    entityId: id,
    details: {
      paymentId,
      amountBefore: Number(before.amount),
      amount: payment.amount,
      paidOnBefore: before.paid_on as string,
      paidOn: payment.paidOn,
      methodBefore: before.method as string,
      method: payment.method,
    },
  });
}

/** Yanlış girilmiş ödemeyi siler. Faturası olan ödeme (iptal edilmiş olsa da) silinmez → SALE_INVOICED. */
export async function deletePayment(id: string, paymentId: string, staff: StaffContext): Promise<void> {
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_payments")
    .delete()
    .eq("id", paymentId)
    .eq("institution_id", id)
    .select("amount, paid_on, method");
  if (error) {
    if (error.code === "23503" && /crm_invoices_payment_id_fkey/.test(error.message)) throw new HttpError(409, "SALE_INVOICED");
    throw dbError(error);
  }
  const row = data?.[0];
  if (!row) throw new HttpError(404, "NOT_FOUND");
  await recordAudit(staff, {
    action: "PAYMENT_DELETED",
    entityType: "institution",
    entityId: id,
    details: { paymentId, amount: Number(row.amount), paidOn: row.paid_on as string, method: row.method as string },
  });
}
