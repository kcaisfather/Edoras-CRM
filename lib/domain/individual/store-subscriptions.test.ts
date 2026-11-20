import { describe, expect, it } from "vitest";
import {
  DEFAULT_STORE_GROUP,
  STORE_GROUPS,
  STORE_MAX_PAGE,
  buildStoreSubscriptions,
  parseStoreSubscriptionQuery,
  storeGroup,
  storeGroupCounts,
  storeGroupWhere,
  storeOwnerIds,
  storePageRange,
  storeProductLabel,
  type StoreSubscriptionRow,
} from "./store-subscriptions";

const row = (over: Partial<StoreSubscriptionRow> = {}): StoreSubscriptionRow => ({
  id: "sub-1",
  user_id: "u1",
  claimed_user_id: null,
  platform: "ios",
  product_id: "edoras_ai_koc_aylik",
  status: "active",
  current_period_end: "2026-12-20T09:00:00Z",
  auto_renew: true,
  environment: "production",
  created_at: "2026-11-20T09:00:00Z",
  updated_at: "2026-11-20T09:00:00Z",
  store_synced_at: "2026-11-20T09:00:01Z",
  ...over,
});

const query = (raw: string) => parseStoreSubscriptionQuery(new URLSearchParams(raw));

describe("ürün adı (panel AI_COACH_WEB_PRODUCTS kopyası)", () => {
  it("bilinen kimlik → ay; bilinmeyen ham hâliyle", () => {
    expect(storeProductLabel("edoras_ai_koc_aylik")).toBe("AI Koç · 1 ay");
    expect(storeProductLabel("edoras_ai_koc_3ay")).toBe("AI Koç · 3 ay");
    expect(storeProductLabel("edoras_insan_koc")).toBe("edoras_insan_koc");
  });
});

describe("grup", () => {
  it("etkin + ek süre hesaba bağlıysa Etkin, değilse Bağlanamadı; iade / bitti ayrı", () => {
    expect(storeGroup("active", "u1")).toBe("live");
    expect(storeGroup("grace", "u1")).toBe("live");
    expect(storeGroup("active", null)).toBe("unbound");
    expect(storeGroup("grace", null)).toBe("unbound");
    expect(storeGroup("refunded", "u1")).toBe("refunded");
    expect(storeGroup("refunded", null)).toBe("refunded");
    expect(storeGroup("expired", null)).toBe("expired");
  });

  it("sunucu süzgeci grupla aynı bölmeyi yapar", () => {
    expect(storeGroupWhere("live")).toEqual({ statuses: ["active", "grace"], bound: true });
    expect(storeGroupWhere("unbound")).toEqual({ statuses: ["active", "grace"], bound: false });
    expect(storeGroupWhere("refunded")).toEqual({ statuses: ["refunded"], bound: null });
    expect(storeGroupWhere("expired")).toEqual({ statuses: ["expired"], bound: null });
    expect(storeGroupWhere("all")).toEqual({ statuses: null, bound: null });
    // Her durum × bağ birleşimi tam bir gruba düşer ve o grubun süzgeci onu seçer (gruplar ayrık + kapsayıcı).
    for (const status of ["active", "grace", "expired", "refunded"] as const) {
      for (const userId of ["u1", null]) {
        const matching = STORE_GROUPS.filter((g) => {
          const w = storeGroupWhere(g);
          const statusOk = w.statuses === null || (w.statuses as readonly string[]).includes(status);
          const boundOk = w.bound === null || w.bound === (userId !== null);
          return statusOk && boundOk;
        });
        expect(matching).toEqual([storeGroup(status, userId)]);
      }
    }
  });

  it("Tümü = dört grubun toplamı", () => {
    expect(storeGroupCounts({ live: 5, unbound: 1, refunded: 2, expired: 7 })).toEqual({
      live: 5,
      unbound: 1,
      refunded: 2,
      expired: 7,
      all: 15,
    });
  });
});

describe("sorgu parametreleri", () => {
  it("boşsa varsayılan: Etkin, iki platform, deneme satırları yok, ilk sayfa", () => {
    expect(query("")).toEqual({ group: DEFAULT_STORE_GROUP, platform: "all", includeSandbox: false, page: 0 });
    expect(DEFAULT_STORE_GROUP).toBe("live");
  });

  it("geçerli değerler", () => {
    expect(query("group=unbound&platform=android&sandbox=1&page=3")).toEqual({
      group: "unbound",
      platform: "android",
      includeSandbox: true,
      page: 3,
    });
    expect(query("group=all&platform=ios&sandbox=0")).toMatchObject({ group: "all", platform: "ios", includeSandbox: false });
  });

  it("bozuk değer → null (uç 400)", () => {
    expect(query("group=active")).toBeNull();
    expect(query("platform=web")).toBeNull();
    expect(query("sandbox=true")).toBeNull();
    expect(query("page=-1")).toBeNull();
    expect(query("page=1.5")).toBeNull();
    expect(query(`page=${STORE_MAX_PAGE + 1}`)).toBeNull();
    expect(query(`page=${STORE_MAX_PAGE}`)).toMatchObject({ page: STORE_MAX_PAGE });
  });

  it("sayfa → aralık (uçlar dahil)", () => {
    expect(storePageRange(0, 100)).toEqual({ from: 0, to: 99 });
    expect(storePageRange(2, 100)).toEqual({ from: 200, to: 299 });
  });
});

describe("buildStoreSubscriptions", () => {
  const names = new Map([
    ["u1", "Ali Demir"],
    ["u2", "Zeynep Kaya"],
  ]);

  it("hesaba bağlı satır: ad, ürün, yenileme, ortam", () => {
    const [item] = buildStoreSubscriptions([row({ product_id: "edoras_ai_koc_3ay", auto_renew: false })], names);
    expect(item).toEqual({
      id: "sub-1",
      platform: "ios",
      productId: "edoras_ai_koc_3ay",
      productLabel: "AI Koç · 3 ay",
      status: "active",
      group: "live",
      binding: "account",
      studentName: "Ali Demir",
      periodEnd: "2026-12-20T09:00:00Z",
      autoRenew: false,
      sandbox: false,
      createdAt: "2026-11-20T09:00:00Z",
      updatedAt: "2026-11-20T09:00:00Z",
      syncedAt: "2026-11-20T09:00:01Z",
    });
  });

  it("çift abonelik: Bağlanamadı + sahibinin adı; hesapsız satır: bağ yok, ad yok", () => {
    const [duplicate, orphan, oldDuplicate] = buildStoreSubscriptions(
      [
        row({ id: "dup", user_id: null, claimed_user_id: "u2", platform: "android" }),
        row({ id: "orphan", user_id: null, claimed_user_id: null, status: "grace" }),
        row({ id: "old-dup", user_id: null, claimed_user_id: "u2", status: "expired" }),
      ],
      names
    );
    expect(duplicate).toMatchObject({ group: "unbound", binding: "duplicate", studentName: "Zeynep Kaya", platform: "android" });
    expect(orphan).toMatchObject({ group: "unbound", binding: "none", studentName: null });
    // Bitmiş çift abonelik "Bitti" grubunda kalır ama bağ bilgisi korunur.
    expect(oldDuplicate).toMatchObject({ group: "expired", binding: "duplicate", studentName: "Zeynep Kaya" });
  });

  it("deneme ortamı işaretlenir; adı bulunamayan hesap null", () => {
    const [item] = buildStoreSubscriptions([row({ environment: "sandbox", user_id: "u9" })], names);
    expect(item).toMatchObject({ sandbox: true, binding: "account", studentName: null });
  });

  it("kısıt dışı platform / durum satırı atılır (web, hediye, bilinmeyen); sıra korunur", () => {
    const items = buildStoreSubscriptions(
      [
        row({ id: "a" }),
        row({ id: "web", platform: "web" }),
        row({ id: "gift", platform: "gift" }),
        row({ id: "weird", status: "paused" }),
        row({ id: "b", platform: "android" }),
      ],
      names
    );
    expect(items.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("ad aranacak hesaplar: bağlı hesap + çift abonelik sahibi, tekrarsız", () => {
    expect(
      storeOwnerIds([
        row({ user_id: "u1" }),
        row({ user_id: null, claimed_user_id: "u2" }),
        row({ user_id: "u1" }),
        row({ user_id: null, claimed_user_id: null }),
      ])
    ).toEqual(["u1", "u2"]);
  });
});
