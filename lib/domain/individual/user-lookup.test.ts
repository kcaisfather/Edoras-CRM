import { describe, expect, it } from "vitest";
import {
  AI_COACH_GIFT_PRODUCT_ID,
  accountContact,
  accountIdConfirmText,
  accountKind,
  accountPhone,
  buildUserCard,
  buildUserReferral,
  buildUserSubscriptions,
  buildUserWebPayments,
  deleteBlock,
  deleteConfirmKind,
  deleteConfirmationMatches,
  displayEmail,
  effectiveSubscriptionStatus,
  emailLookupFilter,
  factsForUser,
  gradeLevelLabel,
  isInLookupScope,
  normalizeTrMobile,
  parseUserLookupQuery,
  phoneFromLoginEmail,
  phoneLoginEmail,
  phoneLookupVariants,
  subscriptionProductLabel,
  toHeardFrom,
  type AccountFacts,
  type InstitutionRef,
  type UserCardInput,
  type UserSubscriptionRow,
  type UserWebPaymentRow,
} from "./user-lookup";

const NOW = new Date("2026-11-20T12:00:00Z");
const USER = "11111111-2222-4333-8444-555555555555";

const institutions = new Map<string, InstitutionRef>([
  ["ind", { name: "Edoras Bireysel YKS", isIndividual: true }],
  ["okul", { name: "Bakırköy Koleji", isIndividual: false }],
  ["okul2", { name: "Açı Dershanesi", isIndividual: false }],
]);

const facts = (over: Partial<AccountFacts> = {}): AccountFacts => ({
  students: [],
  memberships: [],
  institutions,
  hasSubscription: false,
  hasWebPayment: false,
  ...over,
});

const student = (institution_id: string | null, id = "st-1") => ({ id, user_id: USER, institution_id });
const membership = (institution_id: string | null, role: string) => ({ user_id: USER, institution_id, role });

describe("arama kutusu (CG1)", () => {
  it("TR cep yazımları kanonik 05… biçimine iner (panel normalizeMobilePhone)", () => {
    for (const raw of ["0532 123 45 67", "5321234567", "+90 532 123 45 67", "905321234567", "(0532) 123-45-67", "0532.123.45.67"]) {
      expect(parseUserLookupQuery(raw), raw).toEqual({ kind: "phone", phone: "05321234567" });
    }
    expect(normalizeTrMobile("05321234567")).toBe("05321234567");
  });
  it("cep olmayan numara, sabit hat, eksik hane, harf (ad araması) reddedilir", () => {
    for (const raw of ["0212 123 45 67", "532123456", "053212345678", "Ali Veli", "0532abc4567", "", "   ", "@", "ali@", "ali@x"]) {
      expect(parseUserLookupQuery(raw), raw).toBeNull();
    }
    expect(parseUserLookupQuery(undefined)).toBeNull();
    expect(parseUserLookupQuery(`${"a".repeat(250)}@x.com`)).toBeNull();
  });
  it("e-posta kırpılır ve küçük harfe iner", () => {
    expect(parseUserLookupQuery("  Ali.Veli@Ornek.COM ")).toEqual({ kind: "email", email: "ali.veli@ornek.com" });
  });
  it("telefonla girişin yapay adresi telefon aramasına döner", () => {
    expect(parseUserLookupQuery("5321234567@Edoras.com")).toEqual({ kind: "phone", phone: "05321234567" });
    expect(phoneFromLoginEmail("5321234567@edoras.com")).toBe("05321234567");
    expect(phoneFromLoginEmail("5321234567@edoras.com.tr")).toBeNull();
    expect(phoneFromLoginEmail("ali@edoras.com")).toBeNull();
    expect(phoneLoginEmail("05321234567")).toBe("5321234567@edoras.com");
    expect(phoneLookupVariants("05321234567")).toEqual(["05321234567", "5321234567"]);
  });
});

describe("iletişim bilgisi", () => {
  it("yapay giriş adresleri e-posta sayılmaz", () => {
    expect(displayEmail("5321234567@edoras.com")).toBeNull();
    expect(displayEmail("12345678901@internal.local")).toBeNull();
    expect(displayEmail(" Ali@Ornek.com ")).toBe("ali@ornek.com");
    expect(displayEmail(null)).toBeNull();
  });
  it("telefon profilden (eski 10 hane dahil), yoksa yapay adresten", () => {
    expect(accountPhone("5321234567", [])).toBe("05321234567");
    expect(accountPhone(null, [null, "5551112233@edoras.com"])).toBe("05551112233");
    expect(accountPhone("  ", ["ali@ornek.com"])).toBeNull();
    expect(accountPhone("+1 202 555 0100", [])).toBe("+1 202 555 0100");
  });
  it("e-posta profilde yoksa giriş hesabından (gerçekse)", () => {
    expect(accountContact({ phone: null, email: null }, "ali@ornek.com")).toEqual({ phone: null, email: "ali@ornek.com" });
    expect(accountContact({ phone: "05321234567", email: null }, "5321234567@edoras.com")).toEqual({
      phone: "05321234567",
      email: null,
    });
  });
});

describe("kapsam (CG2) + hesap türü", () => {
  it("bireysel öğrenci satırı, AI Koç hakkı ya da web ödemesi olan hesap bulunur", () => {
    expect(isInLookupScope(facts({ students: [student("ind")] }))).toBe(true);
    expect(isInLookupScope(facts({ students: [student("okul")], hasSubscription: true }))).toBe(true);
    expect(isInLookupScope(facts({ hasWebPayment: true }))).toBe(true);
  });
  it("yalnız okul öğrencisi / öğretmen / veli kapsam dışı (nötr 'bulunamadı')", () => {
    expect(isInLookupScope(facts({ students: [student("okul")] }))).toBe(false);
    expect(isInLookupScope(facts({ memberships: [membership("okul", "teacher")] }))).toBe(false);
    expect(isInLookupScope(facts())).toBe(false);
  });
  it("toplu olgular hesap başına süzülür", () => {
    const other = "99999999-2222-4333-8444-555555555555";
    const f = factsForUser(USER, {
      students: [student("ind"), { id: "st-2", user_id: other, institution_id: "okul" }],
      memberships: [membership("ind", "student"), { user_id: other, institution_id: "okul", role: "teacher" }],
      institutions,
      subscriptionUserIds: new Set([other]),
      webPaymentUserIds: new Set([USER]),
    });
    expect(f.students.map((s) => s.id)).toEqual(["st-1"]);
    expect(f.memberships).toHaveLength(1);
    expect(f.hasSubscription).toBe(false);
    expect(f.hasWebPayment).toBe(true);
  });
  it("hesap türü: kurum öğrencisinde yalnız kurum adları (tekrarsız), bireyselde 'Bireysel'", () => {
    expect(accountKind(facts({ students: [student("ind")] }))).toEqual({ kind: "individual" });
    expect(accountKind(facts({ students: [student("okul"), student("okul", "st-2"), student("ind", "st-3")] }))).toEqual({
      kind: "school",
      institutionNames: ["Bakırköy Koleji"],
    });
    expect(accountKind(facts({ students: [student("bilinmeyen")] }))).toEqual({ kind: "school", institutionNames: [] });
    expect(accountKind(facts())).toEqual({ kind: "none" });
  });
});

describe("silme engeli (CG4)", () => {
  it("yalnız bireysel öğrenci: kendi kurumundaki 'student' üyeliği engel değil", () => {
    expect(deleteBlock(facts({ students: [student("ind")], memberships: [membership("ind", "student")] }), false)).toBeNull();
  });
  it("kurumda öğrenci satırı ya da üyelik (veli dahil) → kurum kaydı", () => {
    expect(deleteBlock(facts({ students: [student("ind"), student("okul", "st-2")] }), false)).toBe("school_record");
    expect(deleteBlock(facts({ students: [student("ind")], memberships: [membership("okul", "parent")] }), false)).toBe("school_record");
    expect(deleteBlock(facts({ students: [student(null)] }), false)).toBe("school_record");
  });
  it("okuldan ayrılan öğrencinin PASİF öğrenci üyeliği engel değil; pasif personel ve pasif veli engeller (L10)", () => {
    const passive = (institution_id: string, role: string) => ({ ...membership(institution_id, role), is_active: false });
    const leftSchool = { students: [student("ind")], memberships: [passive("okul", "student"), membership("ind", "student")] };
    expect(deleteBlock(facts(leftSchool), false)).toBeNull();
    const softDeleted = { ...membership("okul", "student"), is_active: true, deleted_at: "2026-11-01T00:00:00Z" };
    expect(deleteBlock(facts({ students: [student("ind")], memberships: [softDeleted] }), false)).toBeNull();
    expect(deleteBlock(facts({ students: [student("ind")], memberships: [passive("okul", "teacher")] }), false)).toBe("staff_account");
    expect(deleteBlock(facts({ students: [student("ind")], memberships: [passive("okul", "parent")] }), false)).toBe("school_record");
  });
  it("yönetici / öğretmen üyeliği ya da süper yönetici → personel", () => {
    expect(deleteBlock(facts({ students: [student("ind")], memberships: [membership("ind", "teacher")] }), false)).toBe("staff_account");
    expect(deleteBlock(facts({ students: [student("ind")] }), true)).toBe("staff_account");
  });
  it("bireysel öğrenci satırı yoksa (yalnız AI Koç alımı) → bireysel değil", () => {
    expect(deleteBlock(facts({ hasSubscription: true }), false)).toBe("not_individual");
  });
});

describe("silme onayı", () => {
  const phone = { phone: "05321234567", email: "ali@ornek.com" };
  it("telefon varsa son 4 hane (boşluk / tire önemsiz)", () => {
    expect(deleteConfirmKind(phone)).toBe("phone_last4");
    expect(deleteConfirmationMatches(phone, USER, "4567")).toBe(true);
    expect(deleteConfirmationMatches(phone, USER, " 45-67 ")).toBe(true);
    expect(deleteConfirmationMatches(phone, USER, "1234")).toBe(false);
    expect(deleteConfirmationMatches(phone, USER, "567")).toBe(false);
    expect(deleteConfirmationMatches(phone, USER, "34567")).toBe(false);
    expect(deleteConfirmationMatches(phone, USER, "ali@ornek.com")).toBe(false);
  });
  it("telefon yoksa e-postanın tamamı (büyük harf önemsiz)", () => {
    const email = { phone: null, email: "ali@ornek.com" };
    expect(deleteConfirmKind(email)).toBe("email");
    expect(deleteConfirmationMatches(email, USER, " ALI@ornek.com ")).toBe(true);
    expect(deleteConfirmationMatches(email, USER, "ali@ornek")).toBe(false);
    expect(deleteConfirmationMatches(email, USER, "")).toBe(false);
  });
  it("ikisi de yoksa hesap kimliğinin ilk 8 karakteri", () => {
    const none = { phone: null, email: null };
    expect(deleteConfirmKind(none)).toBe("account_id");
    expect(accountIdConfirmText(USER)).toBe("11111111");
    expect(deleteConfirmationMatches(none, USER, "11111111")).toBe(true);
    expect(deleteConfirmationMatches(none, USER, "1111111")).toBe(false);
    expect(deleteConfirmationMatches(none, USER, 11111111)).toBe(false);
  });
});

const sub = (over: Partial<UserSubscriptionRow> = {}): UserSubscriptionRow => ({
  id: "sub-1",
  user_id: USER,
  platform: "ios",
  product_id: "edoras_ai_koc_aylik",
  status: "active",
  current_period_end: "2026-12-20T09:00:00Z",
  created_at: "2026-11-01T09:00:00Z",
  updated_at: "2026-11-10T09:00:00Z",
  claimed_user_id: null,
  auto_renew: true,
  environment: "production",
  store_synced_at: "2026-11-10T09:00:01Z",
  ...over,
});

describe("AI Koç hakları", () => {
  it("web / hediye süresi geçince 'Bitti' (panel effectiveSubscriptionStatus); taze mağaza satırı olduğu gibi", () => {
    const past = "2026-11-19T00:00:00Z";
    expect(effectiveSubscriptionStatus({ platform: "web", status: "active", current_period_end: past }, NOW)).toBe("expired");
    expect(effectiveSubscriptionStatus({ platform: "gift", status: "grace", current_period_end: "2026-12-01T00:00:00Z" }, NOW)).toBe("active");
    expect(effectiveSubscriptionStatus({ platform: "web", status: "active", current_period_end: null }, NOW)).toBe("expired");
    expect(effectiveSubscriptionStatus({ platform: "ios", status: "active", current_period_end: past }, NOW)).toBe("active");
    expect(effectiveSubscriptionStatus({ platform: "web", status: "refunded", current_period_end: past }, NOW)).toBe("refunded");
  });
  it("e-posta araması harf duyarsız tam eşleşme; LIKE jokerleri kaçırılır, '*' içeren adres eq ile (L9)", () => {
    expect(emailLookupFilter("ayse@gmail.com")).toEqual({ op: "ilike", value: "ayse@gmail.com" });
    expect(emailLookupFilter("ali_veli%1@x.com")).toEqual({ op: "ilike", value: "ali\\_veli\\%1@x.com" });
    expect(emailLookupFilter("a\\b@x.com")).toEqual({ op: "ilike", value: "a\\\\b@x.com" });
    expect(emailLookupFilter("a*b@x.com")).toEqual({ op: "eq", value: "a*b@x.com" });
  });
  it("mağaza satırı yalnız BAYATSA biter: dönem sonu + 7 gün geçmiş VE 3 gündür okunmamış (panel storeRowIsStale, HK9 + HK11)", () => {
    const oldEnd = "2026-11-10T00:00:00Z"; // NOW'dan 10,5 gün önce
    // Okunma anı yok / 3 günden eski → gece işi de kaçırmış: biter.
    expect(effectiveSubscriptionStatus({ platform: "ios", status: "active", current_period_end: oldEnd }, NOW)).toBe("expired");
    expect(effectiveSubscriptionStatus(
      { platform: "android", status: "grace", current_period_end: oldEnd, store_synced_at: "2026-11-16T00:00:00Z" }, NOW
    )).toBe("expired");
    // Mağaza dün okundu ve hâlâ ek süre diyor (uzun ek süre, Apple eski bitişi tutar): sürer.
    expect(effectiveSubscriptionStatus(
      { platform: "ios", status: "grace", current_period_end: oldEnd, store_synced_at: "2026-11-19T23:00:00Z" }, NOW
    )).toBe("grace");
    // Dönem sonu + 7 gün dolmamış: okunma anına bakılmaz. Dönem sonu yoksa ağ yok.
    expect(effectiveSubscriptionStatus({ platform: "ios", status: "active", current_period_end: "2026-11-14T00:00:00Z" }, NOW)).toBe("active");
    expect(effectiveSubscriptionStatus({ platform: "android", status: "active", current_period_end: null }, NOW)).toBe("active");
  });
  it("etkin önce, sonra son güncellenen; yalnız claimed_user_id → bağlanamadı; mağaza satırında yeniden çek", () => {
    const items = buildUserSubscriptions(
      [
        sub({ id: "old-web", platform: "web", product_id: "edoras_ai_koc_3ay", current_period_end: "2026-10-01T00:00:00Z", updated_at: "2026-11-15T00:00:00Z" }),
        sub({ id: "dup", user_id: null, claimed_user_id: USER, platform: "android", updated_at: "2026-11-01T00:00:00Z" }),
        sub({ id: "gift", platform: "gift", product_id: AI_COACH_GIFT_PRODUCT_ID, status: "expired", updated_at: "2026-11-18T00:00:00Z" }),
        sub({ id: "bad", platform: "huawei" }),
        sub({ id: "bad2", status: "paused" }),
      ],
      USER,
      true,
      NOW
    );
    expect(items.map((i) => i.id)).toEqual(["dup", "gift", "old-web"]);
    const [dup, gift, web] = items;
    expect(dup).toMatchObject({ bound: false, canResync: true, status: "active", sandbox: false, autoRenew: true });
    expect(gift).toMatchObject({ productLabel: "AI Koç · hediye", canResync: false });
    expect(web).toMatchObject({ status: "expired", productLabel: "AI Koç · 3 ay", canResync: false, bound: true });
  });
  it("421 sütunları okunamadıysa yenileme / deneme / son eşitleme alanı hiç yazılmaz", () => {
    const [item] = buildUserSubscriptions([sub({ environment: "sandbox" })], USER, false, NOW);
    expect("autoRenew" in item || "sandbox" in item || "syncedAt" in item).toBe(false);
    const [withColumns] = buildUserSubscriptions([sub({ environment: "sandbox", auto_renew: undefined })], USER, true, NOW);
    expect(withColumns).toMatchObject({ sandbox: true, autoRenew: null });
  });
  it("ürün adı: hediye ve bilinen web/mağaza kimlikleri, bilinmeyen ham", () => {
    expect(subscriptionProductLabel(AI_COACH_GIFT_PRODUCT_ID)).toBe("AI Koç · hediye");
    expect(subscriptionProductLabel("edoras_ai_koc_aylik")).toBe("AI Koç · 1 ay");
    expect(subscriptionProductLabel("x")).toBe("x");
  });
});

const pay = (over: Partial<UserWebPaymentRow> = {}): UserWebPaymentRow => ({
  provider_order_id: "ORD00000001",
  product_id: "edoras_ai_koc_aylik",
  months: 1,
  amount_kurus: 35_000,
  status: "paid",
  settle_outcome: "started",
  period_end: "2026-12-20T09:00:00Z",
  paid_at: "2026-11-20T09:00:00Z",
  refunded_at: null,
  created_at: "2026-11-20T08:59:00Z",
  takeover_at: null,
  ...over,
});

describe("web ödemeleri", () => {
  it("durum Web ödemeleri ekranıyla aynı; ödenmemişler ayrı; en yeni üstte; bilinmeyen durum atılır", () => {
    const items = buildUserWebPayments([
      pay({ provider_order_id: "A0000001", created_at: "2026-11-01T00:00:00Z" }),
      pay({ provider_order_id: "B0000001", created_at: "2026-11-03T00:00:00Z", settle_outcome: "store_conflict" }),
      pay({ provider_order_id: "C0000001", created_at: "2026-11-02T00:00:00Z", status: "refunded" }),
      pay({ provider_order_id: "D0000001", created_at: "2026-11-04T00:00:00Z", status: "pending", paid_at: null, settle_outcome: null }),
      pay({ provider_order_id: "E0000001", created_at: "2026-11-05T00:00:00Z", status: "failed", paid_at: null, settle_outcome: null }),
      pay({ provider_order_id: "F0000001", created_at: "2026-11-06T00:00:00Z", takeover_at: "2026-11-06T00:00:00Z" }),
      pay({ provider_order_id: "G0000001", status: "weird" }),
    ]);
    expect(items.map((i) => [i.orderId, i.state])).toEqual([
      ["F0000001", "needs_refund"],
      ["E0000001", "failed"],
      ["D0000001", "pending"],
      ["B0000001", "needs_refund"],
      ["C0000001", "refunded"],
      ["A0000001", "granted"],
    ]);
    expect(items[5]).toMatchObject({ productLabel: "AI Koç · 1 ay", amountKurus: 35_000 });
  });
  it("421 yokken (devir alanı yok) satır yine okunur", () => {
    const row420: UserWebPaymentRow = pay();
    delete row420.takeover_at;
    expect(buildUserWebPayments([row420])[0].state).toBe("granted");
  });
});

describe("bireysel kayıt", () => {
  const names = new Map([["tutor-1", "Ayşe Öğretmen Özel Ders"], ["okul", "Bakırköy Koleji"]]);
  const campaigns = new Map([["camp-1", { code: "ACI2027", name: "Açı 2027" }]]);
  it("getiren: kampanya kodu + ad, kurum kodu, öğretmen daveti; ad yoksa null alan", () => {
    expect(buildUserReferral({ source: "campaign", tutor_institution_id: null, campaign_code_id: "camp-1" }, names, campaigns)).toEqual({
      source: "campaign",
      code: "ACI2027",
      name: "Açı 2027",
    });
    expect(buildUserReferral({ source: "institution", tutor_institution_id: null, institution_id: "okul" }, names, campaigns)).toEqual({
      source: "institution",
      name: "Bakırköy Koleji",
    });
    expect(buildUserReferral({ source: "tutor", tutor_institution_id: "tutor-1" }, names, campaigns)).toEqual({
      source: "tutor",
      name: "Ayşe Öğretmen Özel Ders",
    });
    expect(buildUserReferral({ source: "campaign", tutor_institution_id: null, campaign_code_id: "yok" }, names, campaigns)).toEqual({
      source: "campaign",
      code: null,
      name: null,
    });
    expect(buildUserReferral({ source: "x", tutor_institution_id: null }, names, campaigns)).toBeNull();
    expect(buildUserReferral(null, names, campaigns)).toBeNull();
  });
  it("seviye etiketi ve 'Nereden duydun?'", () => {
    expect(gradeLevelLabel(12)).toBe("12. sınıf");
    expect(gradeLevelLabel(13)).toBe("Mezun");
    expect(toHeardFrom("tiktok")).toBe("tiktok");
    expect(toHeardFrom("radyo")).toBeNull();
  });
});

describe("kart", () => {
  const input = (over: Partial<UserCardInput> = {}): UserCardInput => ({
    userId: USER,
    profile: { full_name: "  Ali Veli ", phone: "05321234567", email: null, is_super_admin: false },
    auth: { email: "5321234567@edoras.com", createdAt: "2026-10-01T00:00:00Z", lastSignInAt: "2026-11-19T10:00:00Z" },
    facts: facts({ students: [student("ind")], memberships: [membership("ind", "student")] }),
    individual: { gradeLevel: 12, referral: null },
    subscriptions: { rows: [sub()], storeColumns: true },
    webPaymentRows: [pay()],
    now: NOW,
    ...over,
  });
  it("bireysel hesap: yapay adres gösterilmez, silinebilir, onay telefonun son 4 hanesi", () => {
    const card = buildUserCard(input());
    expect(card).toMatchObject({
      fullName: "Ali Veli",
      phone: "05321234567",
      email: null,
      createdAt: "2026-10-01T00:00:00Z",
      account: { kind: "individual" },
      storeColumns: true,
      deletion: { allowed: true, block: null, confirm: "phone_last4" },
    });
    expect(card.subscriptions).toHaveLength(1);
    expect(card.webPayments).toHaveLength(1);
  });
  it("bağlı hesaplar (438): Apple önce, gizli adres işaretli, belirteç yalnız Apple'da; tablo yoksa alan yok", () => {
    expect("socialIdentities" in buildUserCard(input())).toBe(false);
    expect("socialIdentities" in buildUserCard(input({ socialIdentityRows: null }))).toBe(false);
    const card = buildUserCard(
      input({
        socialIdentityRows: [
          { provider: "google", provider_email: " Ogrenci@Example.com ", created_at: "2026-11-20T09:00:00Z", last_used_at: null, apple_token_stored: false },
          { provider: "apple", provider_email: "x1@privaterelay.appleid.com", created_at: "2026-11-21T09:00:00Z", last_used_at: "2026-11-27T09:00:00Z", apple_token_stored: true },
          { provider: "facebook", provider_email: null, created_at: "2026-11-22T09:00:00Z", last_used_at: null, apple_token_stored: false },
        ],
      })
    );
    expect(card.socialIdentities).toEqual([
      { provider: "apple", email: "x1@privaterelay.appleid.com", privateRelay: true, linkedAt: "2026-11-21T09:00:00Z",
        lastUsedAt: "2026-11-27T09:00:00Z", appleTokenStored: true },
      { provider: "google", email: "ogrenci@example.com", privateRelay: false, linkedAt: "2026-11-20T09:00:00Z",
        lastUsedAt: null, appleTokenStored: null },
    ]);
    expect(buildUserCard(input({ socialIdentityRows: [] })).socialIdentities).toEqual([]);
  });
  it("420 yoksa web ödemeleri alanı yok; Auth okunamadıysa tarihler boş", () => {
    const card = buildUserCard(input({ webPaymentRows: null, auth: null }));
    expect("webPayments" in card).toBe(false);
    expect(card.createdAt).toBeNull();
    expect(card.lastSignInAt).toBeNull();
  });
  it("AI Koç alan kurum öğrencisi: yalnız kurum adı, silinemez", () => {
    const card = buildUserCard(
      input({
        facts: facts({ students: [student("okul")], memberships: [membership("okul", "student")], hasSubscription: true }),
        individual: null,
      })
    );
    expect(card.account).toEqual({ kind: "school", institutionNames: ["Bakırköy Koleji"] });
    expect(card.individual).toBeNull();
    expect(card.deletion).toMatchObject({ allowed: false, block: "school_record" });
  });
  it("web ödemeleri en çok 20", () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      pay({ provider_order_id: `ORD${String(i).padStart(8, "0")}`, created_at: new Date(Date.UTC(2026, 10, 1, i)).toISOString() })
    );
    expect(buildUserCard(input({ webPaymentRows: rows })).webPayments).toHaveLength(20);
  });
});
