import "server-only";

import { HttpError, type StaffContext } from "@/lib/api/server";
import type { StoreResyncResult } from "@/lib/domain/individual/panel-actions";
import {
  GIFT_MESSAGES,
  USER_GIFT_EVENT_LIMIT,
  isGiftReject,
  parseGiftGrantResult,
  parseGiftRevokeResult,
  type GiftGrantResult,
  type GiftReject,
  type GiftRevokeResult,
} from "@/lib/domain/individual/gifts";
import type {
  IndividualGiftGrantInput,
  IndividualGiftRevokeInput,
  IndividualUserDeleteInput,
} from "@/lib/domain/individual/schemas";
import { STORE_PLATFORMS } from "@/lib/domain/individual/store-subscriptions";
import {
  DELETE_BLOCK_MESSAGES,
  USER_CHOICE_LIMIT,
  USER_LOOKUP_MESSAGES,
  USER_WEB_PAYMENT_LIMIT,
  accountContact,
  accountKind,
  buildUserCard,
  buildUserReferral,
  deleteBlock,
  deleteConfirmationMatches,
  factsForUser,
  individualStudents,
  isInLookupScope,
  parseUserLookupQuery,
  phoneLoginEmail,
  phoneLookupVariants,
  toHeardFrom,
  type AccountFacts,
  type IndividualRecord,
  type IndividualUserCard,
  type UserChoice,
  type UserLookupResult,
} from "@/lib/domain/individual/user-lookup";
import { recordAudit } from "./audit";
import {
  findEdorasProfilesByEmail,
  findEdorasProfilesByPhone,
  getEdorasAuthAccountInfo,
  getEdorasCampaignCodesByIds,
  getEdorasIndividualRecordRaw,
  getEdorasInstitutionNames,
  getEdorasLookupFacts,
  getEdorasLookupProfile,
  getEdorasSubscriptionOwner,
  grantEdorasGift,
  listEdorasUserGiftEvents,
  listEdorasUserSocialIdentities,
  listEdorasUserSubscriptions,
  listEdorasUserWebPayments,
  revokeEdorasGift,
  type EdorasAuthAccountInfo,
  type EdorasLookupProfile,
} from "./edoras";
import { PANEL_TIMEOUT_REASON, requestPanelAccountDelete, requestPanelStoreResync } from "./individual-panel";

/**
 * Bireysel → Kullanıcı ara (G9, CG1–CG4 20.11). Yalnız ADMIN (uçlar `requireStaff({ role: "ADMIN" })`). Kurallar saf:
 * lib/domain/individual/user-lookup.ts. Edoras okuması lib/server/edoras.ts'te (SALT okuma); iki düğme panelin bireysel
 * sunucusundan gider (lib/server/individual-panel.ts). Arama işlem kaydına yazılmaz; düğmeler yazılır, kişisel veri
 * (ad, telefon, e-posta) YAZILMAZ.
 */

/** Auth okunamazsa kart yine açılır (tarih alanları boş); hata yalnız durum koduyla loglanır. */
async function authInfoOrNull(userId: string): Promise<EdorasAuthAccountInfo | null> {
  try {
    return await getEdorasAuthAccountInfo(userId);
  } catch (err) {
    console.error(`[individual-users] giriş hesabı okunamadı (${err instanceof HttpError ? err.reason : "unknown"})`);
    return null;
  }
}

/** Tek hesabın olguları; kapsam dışıysa null (nötr "bulunamadı"). */
async function scopedFacts(userId: string): Promise<AccountFacts | null> {
  const facts = factsForUser(userId, await getEdorasLookupFacts([userId]));
  return isInLookupScope(facts) ? facts : null;
}

/** Bireysel öğrenci satırının kaydı (getiren adı / kampanya kodu dahil). */
async function loadIndividualRecord(studentId: string): Promise<IndividualRecord> {
  const raw = await getEdorasIndividualRecordRaw(studentId);
  const ref = raw.referral;
  const institutionId = ref?.source === "institution" ? ref.institution_id : ref?.source === "tutor" ? ref.tutor_institution_id : null;
  const campaignId = ref?.source === "campaign" ? ref.campaign_code_id : null;
  const [names, campaigns] = await Promise.all([
    institutionId ? getEdorasInstitutionNames([institutionId]) : Promise.resolve(new Map<string, string>()),
    campaignId ? getEdorasCampaignCodesByIds([campaignId]) : Promise.resolve([]),
  ]);
  const record: IndividualRecord = {
    gradeLevel: raw.gradeLevel,
    referral: buildUserReferral(ref, names, new Map(campaigns.map((c) => [c.id, { code: c.code, name: c.name }]))),
  };
  if (raw.city !== undefined) record.city = raw.city?.trim() || null;
  if (raw.heardFrom !== undefined) record.heardFrom = toHeardFrom(raw.heardFrom);
  return record;
}

async function buildCard(profile: EdorasLookupProfile, facts: AccountFacts): Promise<IndividualUserCard> {
  const individualStudent = individualStudents(facts)[0] ?? null;
  const [auth, subscriptions, webPaymentRows, giftEventRows, individual, socialIdentityRows] = await Promise.all([
    authInfoOrNull(profile.id),
    listEdorasUserSubscriptions(profile.id),
    listEdorasUserWebPayments(profile.id, USER_WEB_PAYMENT_LIMIT),
    listEdorasUserGiftEvents(profile.id, USER_GIFT_EVENT_LIMIT),
    individualStudent ? loadIndividualRecord(individualStudent.id) : Promise.resolve(null),
    listEdorasUserSocialIdentities(profile.id),
  ]);
  return buildUserCard({
    userId: profile.id,
    profile,
    auth,
    facts,
    individual,
    subscriptions,
    webPaymentRows,
    giftEventRows,
    socialIdentityRows,
    now: new Date(),
  });
}

/**
 * Arama (CG1): telefon ya da e-posta, TAM eşleşme. Bozuk girdi 400 (Türkçe metin `fields.q`). Kapsam (CG2) dışı ya da
 * yok → `not_found`. Tek hesap → kart; birden çok (seyrek) → seçim listesi (ad + hesap türü + açılış).
 */
export async function searchIndividualUsers(rawQuery: string | null): Promise<UserLookupResult> {
  const query = parseUserLookupQuery(rawQuery);
  if (!query) throw new HttpError(400, "VALIDATION", { q: USER_LOOKUP_MESSAGES.invalidQuery });

  const profiles =
    query.kind === "phone"
      ? await findEdorasProfilesByPhone(phoneLookupVariants(query.phone), phoneLoginEmail(query.phone))
      : await findEdorasProfilesByEmail(query.email);
  if (profiles.length === 0) return { result: "not_found" };

  const all = await getEdorasLookupFacts(profiles.map((p) => p.id));
  const inScope = profiles
    .map((profile) => ({ profile, facts: factsForUser(profile.id, all) }))
    .filter(({ facts }) => isInLookupScope(facts));
  if (inScope.length === 0) return { result: "not_found" };

  if (inScope.length === 1) return { result: "card", card: await buildCard(inScope[0].profile, inScope[0].facts) };

  const shown = inScope.slice(0, USER_CHOICE_LIMIT);
  const auths = await Promise.all(shown.map(({ profile }) => authInfoOrNull(profile.id)));
  const choices: UserChoice[] = shown
    .map(({ profile, facts }, i) => ({
      userId: profile.id,
      fullName: profile.full_name?.trim() || null,
      account: accountKind(facts),
      createdAt: auths[i]?.createdAt ?? null,
    }))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.userId.localeCompare(b.userId));
  return { result: "choices", choices };
}

/** Kart kimlikle (seçim listesinden ya da yenileme). Kapsam yeniden denetlenir; dışındaysa `not_found`. */
export async function getIndividualUserCard(userId: string): Promise<UserLookupResult> {
  const profile = await getEdorasLookupProfile(userId);
  if (!profile) return { result: "not_found" };
  const facts = await scopedFacts(userId);
  if (!facts) return { result: "not_found" };
  return { result: "card", card: await buildCard(profile, facts) };
}

/**
 * "Mağazadan yeniden çek": abonelik bu hesabın (user_id ya da çift abonelikte claimed_user_id) App Store / Google Play
 * satırı olmalı (değilse 404). Panel mağazayı okur ve satırı yazar; CRM yalnız sonucu iletir ve işlem kaydına yazar.
 */
export async function resyncIndividualStoreSubscription(
  userId: string,
  subscriptionId: string,
  staff: StaffContext
): Promise<StoreResyncResult> {
  const owner = await getEdorasSubscriptionOwner(subscriptionId);
  const belongs = owner && (owner.user_id === userId || owner.claimed_user_id === userId);
  if (!owner || !belongs || !(STORE_PLATFORMS as readonly string[]).includes(owner.platform)) throw new HttpError(404, "NOT_FOUND");

  const result = await requestPanelStoreResync(subscriptionId);
  await recordAudit(staff, {
    action: "INDIVIDUAL_STORE_RESYNCED",
    entityType: "store_subscription",
    entityId: subscriptionId,
    entityLabel: subscriptionId,
    details: { result: result.result, status: result.result === "applied" ? result.status : null },
  });
  return result;
}

/**
 * "Hesabı sil" (CG4): yalnız bireysel hesap. Sunucu panelden ÖNCE yeniden denetler — kapsam (yoksa 404), silme engeli
 * (409 INDIVIDUAL_NOT_DELETABLE + metin), onay (telefonun son 4 hanesi / e-posta; eşleşmezse 400). Etkin AI Koç hakkında
 * panel 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION döner (uyarı metniyle); yönetici "Yine de sil" derse `acknowledgeSubscription`.
 * İşlem kaydı: yalnız kullanıcı kimliği + uyarı onaylandı mı.
 */
export async function deleteIndividualAccount(
  userId: string,
  input: IndividualUserDeleteInput,
  staff: StaffContext
): Promise<{ deleted: true }> {
  const profile = await getEdorasLookupProfile(userId);
  if (!profile) throw new HttpError(404, "NOT_FOUND");
  const facts = await scopedFacts(userId);
  if (!facts) throw new HttpError(404, "NOT_FOUND");

  const block = deleteBlock(facts, profile.is_super_admin === true);
  if (block) throw new HttpError(409, "INDIVIDUAL_NOT_DELETABLE", { message: DELETE_BLOCK_MESSAGES[block] }, `delete:${block}`);

  // Onay Auth'taki güncel adresle de denetlenir (telefonla girişte telefon oradan çıkar); okunamazsa silme DURUR (502).
  const auth = await getEdorasAuthAccountInfo(userId);
  if (!deleteConfirmationMatches(accountContact(profile, auth?.email), userId, input.confirm)) {
    throw new HttpError(400, "VALIDATION", { confirm: USER_LOOKUP_MESSAGES.confirmMismatch });
  }

  let result: { deleted: true };
  try {
    result = await requestPanelAccountDelete(userId, input.acknowledgeSubscription);
  } catch (err) {
    // L1 (20.11): zaman aşımında panel silmeyi bitirmiş olabilir — iz kalsın ki "kim, ne zaman denedi" görünsün.
    if (err instanceof HttpError && err.reason === PANEL_TIMEOUT_REASON) {
      try {
        await recordAudit(staff, {
          action: "INDIVIDUAL_ACCOUNT_DELETE_UNCONFIRMED",
          entityType: "individual_account",
          entityId: userId,
          entityLabel: userId,
          details: { acknowledgedSubscription: input.acknowledgeSubscription },
        });
      } catch {
        // İşlem kaydı yazılamadı: asıl hata (sonuç bilinmiyor) yine yöneticiye gider.
      }
    }
    throw err;
  }
  await recordAudit(staff, {
    action: "INDIVIDUAL_ACCOUNT_DELETED",
    entityType: "individual_account",
    entityId: userId,
    entityLabel: userId,
    details: { acknowledgedSubscription: input.acknowledgeSubscription },
  });
  return result;
}

// --- AI Koç hediyesi ELLE (440, kullanıcı kararı 27.11) ---

function staffActor(staff: StaffContext): string {
  return staff.email ?? staff.fullName ?? staff.userId;
}

/** Panelin reddi → HTTP: alan doğrulaması 400 (Türkçe metin alanda), hesap/satır yok 404, beklenmeyen 500. */
function giftRejectError(reject: GiftReject, what: "grant" | "revoke"): HttpError {
  if (reject.reject === "not_found") return new HttpError(404, "NOT_FOUND");
  if (reject.reject === "invalid" && reject.field === "days") return new HttpError(400, "VALIDATION", { days: GIFT_MESSAGES.daysRange });
  if (reject.reject === "invalid" && reject.field === "note") return new HttpError(400, "VALIDATION", { note: GIFT_MESSAGES.noteRequired });
  return new HttpError(500, "INTERNAL", undefined, `gift:${what}:unexpected`);
}

/**
 * "Hediye ver": kapsam yeniden denetlenir (dışındaysa 404). Ücretli hak sürüyorsa panel `paid_active` döner — hata
 * değil, sonuç olarak iletilir (ekran açıklar). İşlem kaydına yalnız gün + sonuç; NOT yazılmaz (panel defterinde).
 */
export async function grantIndividualGift(
  userId: string,
  input: IndividualGiftGrantInput,
  staff: StaffContext
): Promise<GiftGrantResult> {
  if (!(await scopedFacts(userId))) throw new HttpError(404, "NOT_FOUND");
  const result = parseGiftGrantResult(await grantEdorasGift(userId, input.days, input.note, staffActor(staff)));
  if (isGiftReject(result)) throw giftRejectError(result, "grant");
  if (result.outcome !== "paid_active") {
    await recordAudit(staff, {
      action: "INDIVIDUAL_GIFT_GRANTED",
      entityType: "individual_account",
      entityId: userId,
      entityLabel: userId,
      details: { days: input.days, outcome: result.outcome },
    });
  }
  return result;
}

/**
 * "Geri al": satır bu hesabın etkin hediyesi olmalı (değilse 404). Satır hemen biter; zaten bittiyse `not_active`.
 * İşlem kaydına NOT yazılmaz.
 */
export async function revokeIndividualGift(
  userId: string,
  subscriptionId: string,
  input: IndividualGiftRevokeInput,
  staff: StaffContext
): Promise<GiftRevokeResult> {
  if (!(await scopedFacts(userId))) throw new HttpError(404, "NOT_FOUND");
  const owner = await getEdorasSubscriptionOwner(subscriptionId);
  if (!owner || owner.user_id !== userId || owner.platform !== "gift") {
    throw new HttpError(404, "NOT_FOUND");
  }
  const result = parseGiftRevokeResult(await revokeEdorasGift(userId, subscriptionId, input.note, staffActor(staff)));
  if (isGiftReject(result)) throw giftRejectError(result, "revoke");
  if (result.outcome === "revoked") {
    await recordAudit(staff, {
      action: "INDIVIDUAL_GIFT_REVOKED",
      entityType: "individual_account",
      entityId: userId,
      entityLabel: userId,
      details: { subscriptionId },
    });
  }
  return result;
}
