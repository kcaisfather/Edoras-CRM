import { describe, expect, it } from "vitest";
import individual from "@/messages/features/individual.tr.json";
import {
  CAMPAIGN_CODE_MESSAGES,
  CAMPAIGN_OWNER_TYPES,
  HEARD_FROM_VALUES,
  REFERRAL_SOURCES,
  campaignCodeProblem,
  campaignCodeStatus,
  campaignExpiresAt,
  campaignLastValidDay,
  canonicalSignupCode,
  isAllowedCampaignCode,
  normalizeCampaignCode,
  normalizeJoinCode,
} from "./campaign-codes";
import { CAMPAIGN_MSG, campaignCodeCreateSchema } from "./schemas";

// Panel scripts/signup-code.test.ts ile aynı örnekler: kural iki depoda birebir.
describe("kod biçimi (panel lib/signup-code.ts kopyası)", () => {
  it("giriş tek biçime iner: kırpılır, boşluk/tire atılır, Türkçe ı/i/İ → I, büyük harf", () => {
    expect(canonicalSignupCode(" acı-2027 ")).toBe("ACI2027");
    expect(canonicalSignupCode("İzmir12")).toBe("IZMIR12");
    expect(canonicalSignupCode("pvfd n3a4")).toBe("PVFDN3A4");
    expect(canonicalSignupCode("ŞEKER1")).toBeNull(); // Ş kodda yok
    expect(canonicalSignupCode("AB1")).toBeNull(); // < 4
    expect(canonicalSignupCode("A".repeat(13))).toBeNull(); // > 12
    expect(canonicalSignupCode(42)).toBeNull();
  });

  it("katıl kodu biçimi: 8 karakter, alfabe 0/1/O/I/L içermez", () => {
    expect(normalizeJoinCode("pvfd-n3a4")).toBe("PVFDN3A4");
    expect(normalizeJoinCode("EDORAS01")).toBeNull();
    expect(normalizeJoinCode("ABCDEFG")).toBeNull();
  });

  it("kampanya kodu katıl kodu biçimine düşemez (tek alanda iki tür karışmasın)", () => {
    expect(isAllowedCampaignCode("ABCDEFGH")).toBe(false);
    expect(normalizeCampaignCode("abcd-efgh")).toBeNull();
    expect(normalizeCampaignCode("edoras01")).toBe("EDORAS01");
    expect(normalizeCampaignCode("kamp30")).toBe("KAMP30");
    expect(normalizeCampaignCode("acı2027")).toBe("ACI2027");
    // 8 karakter ama içinde katıl alfabesinde olmayan harf/rakam var → kampanya olabilir.
    expect(normalizeCampaignCode("KAMPANYA")).toBeNull(); // K,A,M,P,N,Y hepsi alfabede
    expect(normalizeCampaignCode("KAMPANY1")).toBe("KAMPANY1");
    expect(normalizeCampaignCode("KAMPANYAX")).toBe("KAMPANYAX"); // 9 karakter
  });

  it("ret nedeni: biçim mi, sınıf koduna benzerlik mi", () => {
    expect(campaignCodeProblem("ACI2027")).toBeNull();
    expect(campaignCodeProblem("ŞEKER1")).toBe("format");
    expect(campaignCodeProblem("ab")).toBe("format");
    expect(campaignCodeProblem("abcd-efgh")).toBe("join_code_shape");
    expect(CAMPAIGN_CODE_MESSAGES.join_code_shape).toBe(
      "Bu biçim sınıf koduyla karışır; içine 0, 1, O, I ya da L koyun veya uzunluğu değiştirin."
    );
  });
});

describe("son geçerli gün ↔ expires_at", () => {
  it("son gün dahil: expires_at ertesi gün 00:00 İstanbul", () => {
    expect(campaignExpiresAt("2026-12-31")).toBe("2027-01-01T00:00:00+03:00");
    expect(campaignLastValidDay("2027-01-01T00:00:00+03:00")).toBe("2026-12-31");
    // Veritabanı UTC döndürür.
    expect(campaignLastValidDay("2026-12-31T21:00:00+00:00")).toBe("2026-12-31");
    expect(campaignLastValidDay(null)).toBeNull();
    expect(campaignLastValidDay("bozuk")).toBeNull();
  });

  it("durum: kapalı > süresi doldu > açık", () => {
    const now = new Date("2026-11-19T12:00:00+03:00");
    expect(campaignCodeStatus({ disabledAt: null, expiresAt: null }, now)).toBe("active");
    expect(campaignCodeStatus({ disabledAt: null, expiresAt: "2026-11-20T00:00:00+03:00" }, now)).toBe("active");
    expect(campaignCodeStatus({ disabledAt: null, expiresAt: "2026-11-19T00:00:00+03:00" }, now)).toBe("expired");
    expect(campaignCodeStatus({ disabledAt: "2026-11-01T10:00:00Z", expiresAt: "2026-11-19T00:00:00+03:00" }, now)).toBe("disabled");
  });
});

describe("campaignCodeCreateSchema", () => {
  const today = "2026-11-19";
  const valid = { code: " acı-2027 ", name: "Açı YKS 2027", ownerName: "Açı Yayınları", ownerType: "publisher", lastValidDay: "" };

  it("kodu kanonik biçime çevirir, boş son gün = süresiz", () => {
    const r = campaignCodeCreateSchema(today).parse(valid);
    expect(r).toEqual({ code: "ACI2027", name: "Açı YKS 2027", ownerName: "Açı Yayınları", ownerType: "publisher", lastValidDay: null });
  });

  it("sınıf koduna benzeyen kod, geçmiş gün, bilinmeyen tür ve boş ad reddedilir (Türkçe alan mesajı)", () => {
    const r = campaignCodeCreateSchema(today).safeParse({ ...valid, code: "ABCD-EFGH", lastValidDay: "2026-11-18", ownerType: "x", name: " " });
    expect(r.success).toBe(false);
    const byPath = Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));
    expect(byPath.code).toBe(CAMPAIGN_CODE_MESSAGES.join_code_shape);
    expect(byPath.lastValidDay).toBe(CAMPAIGN_MSG.pastDay);
    expect(byPath.ownerType).toBe(CAMPAIGN_MSG.ownerType);
    expect(byPath.name).toBe(CAMPAIGN_MSG.nameRequired);
  });

  it("bugün son gün olabilir; bozuk tarih reddedilir; 120 karakter sınırı", () => {
    expect(campaignCodeCreateSchema(today).parse({ ...valid, lastValidDay: today }).lastValidDay).toBe(today);
    expect(campaignCodeCreateSchema(today).safeParse({ ...valid, lastValidDay: "2026-02-30" }).success).toBe(false);
    expect(campaignCodeCreateSchema(today).safeParse({ ...valid, ownerName: "x".repeat(121) }).success).toBe(false);
  });
});

describe("etiketler", () => {
  it("her sahip türü, 'Nereden duydun?' seçeneği ve getiren kaynağının Türkçe etiketi var", () => {
    const ownerTypes = individual.ownerTypes as Record<string, string>;
    const heardFrom = individual.heardFrom as Record<string, string>;
    const sources = individual.sources as Record<string, string>;
    for (const v of CAMPAIGN_OWNER_TYPES) expect(ownerTypes[v], v).toBeTruthy();
    for (const v of HEARD_FROM_VALUES) expect(heardFrom[v], v).toBeTruthy();
    for (const v of REFERRAL_SOURCES) expect(sources[v], v).toBeTruthy();
  });

  it("değerler ve etiketler panel 418 / lib/signup-code.ts ile aynı", () => {
    expect([...CAMPAIGN_OWNER_TYPES]).toEqual(["creator", "publisher", "ad", "school", "other"]);
    expect([...HEARD_FROM_VALUES]).toEqual([
      "instagram", "tiktok", "youtube", "search", "store", "friend_family", "school", "teacher", "national_exam", "other",
    ]);
    expect(individual.heardFrom).toEqual({
      instagram: "Instagram",
      tiktok: "TikTok",
      youtube: "YouTube",
      search: "Google / internette aradım",
      store: "Uygulama mağazasında gördüm",
      friend_family: "Arkadaş / aile",
      school: "Okul / dershane",
      teacher: "Öğretmen",
      national_exam: "Türkiye geneli deneme",
      other: "Diğer",
    });
    expect(individual.ownerTypes).toEqual({
      creator: "İçerik üreticisi",
      publisher: "Yayınevi",
      ad: "Reklam",
      school: "Okul",
      other: "Diğer",
    });
  });
});
