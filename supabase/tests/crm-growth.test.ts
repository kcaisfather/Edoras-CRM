/** 20261230120000_crm_growth + 20261230150000_crm_growth_auto — reklamlar, günlük sayılar, kararlar, günlük fotoğraf, otomatik okuma (PGlite). */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, helpers } from "./harness";

let db: PGlite;
const h = () => helpers(db);
const TABLES = ["crm_growth_arms", "crm_growth_arm_days", "crm_growth_decisions", "crm_growth_snapshots", "crm_growth_sync"];

const arm = (tag: string | null, over: Record<string, unknown> = {}) => {
  const row = { name: "Video", channel: "instagram", audience: "student", budget: 8000, ...over };
  return [tag, row.name, row.channel, row.audience, row.budget];
};
const INSERT_ARM = "insert into crm_growth_arms (tag, name, channel, audience, daily_budget_kurus) values ($1, $2, $3, $4, $5) returning id";
const INSERT_DAY = "insert into crm_growth_arm_days (arm_id, day, spend_kurus, impressions, clicks) values ($1, $2::date, $3, $4, $5)";

let armId = "";

beforeAll(async () => {
  db = await createTestDb();
  armId = (await h().one<{ id: string }>(INSERT_ARM, arm("meta-ig-hedef-video"))).id;
}, 60_000);
afterAll(async () => {
  await db?.close();
});

describe("crm_growth_arms", () => {
  it("etiket tekil; etiketsiz reklam birden çok olabilir", async () => {
    expect(await h().failure(INSERT_ARM, arm("meta-ig-hedef-video"))).toBe("crm_growth_arms_tag_key");
    expect(await h().failure(INSERT_ARM, arm(null))).toBeNull();
    expect(await h().failure(INSERT_ARM, arm(null))).toBeNull();
  });

  it("etiket biçimi, ad, kanal, kitle ve bütçe kuralları", async () => {
    for (const tag of ["Büyük", "-basta", "a b", "yok", "", "a".repeat(61)]) {
      expect(await h().failure(INSERT_ARM, arm(tag)), tag).toBe("crm_growth_arms_tag_check");
    }
    expect(await h().failure(INSERT_ARM, arm("x1", { name: "  " }))).toBe("crm_growth_arms_name_check");
    expect(await h().failure(INSERT_ARM, arm("x2", { channel: "facebook" }))).toBe("crm_growth_arms_channel_check");
    expect(await h().failure(INSERT_ARM, arm("x3", { audience: "parent" }))).toBe("crm_growth_arms_audience_check");
    expect(await h().failure(INSERT_ARM, arm("x4", { budget: -1 }))).toBe("crm_growth_arms_budget_check");
  });
});

describe("crm_growth_arm_days", () => {
  it("reklam × gün tek satır; aynı gün üzerine yazılır", async () => {
    expect(await h().failure(INSERT_DAY, [armId, "2026-12-28", 8000, 1200, 30])).toBeNull();
    expect(await h().failure(INSERT_DAY, [armId, "2026-12-28", 8000, 1200, 30])).toBe("crm_growth_arm_days_pkey");
    await db.query(`${INSERT_DAY} on conflict (arm_id, day) do update set spend_kurus = excluded.spend_kurus`, [armId, "2026-12-28", 7950, 1200, 30]);
    const row = await h().one<{ n: number; spend: number }>("select count(*)::int as n, max(spend_kurus) as spend from crm_growth_arm_days");
    expect(row).toEqual({ n: 1, spend: 7950 });
  });

  it("negatif sayı ve 2026 öncesi gün reddedilir; günü olan reklam silinemez", async () => {
    expect(await h().failure(INSERT_DAY, [armId, "2026-12-27", -1, 0, 0])).toBe("crm_growth_arm_days_values_check");
    expect(await h().failure(INSERT_DAY, [armId, "2026-12-27", 1, 0, -2])).toBe("crm_growth_arm_days_values_check");
    expect(await h().failure(INSERT_DAY, [armId, "2025-12-27", 1, 0, 0])).toBe("crm_growth_arm_days_day_check");
    expect(await h().failure("delete from crm_growth_arms where id = $1", [armId])).toBe("crm_growth_arm_days_arm_id_fkey");
  });
});

describe("crm_growth_decisions", () => {
  const DECISION = "insert into crm_growth_decisions (arm_id, title, status, outcome, closed_at) values ($1, $2, $3, $4, $5)";
  it("açık kararın sonucu ve kapanışı olmaz; kapananın kapanış anı zorunlu", async () => {
    expect(await h().failure(DECISION, [armId, "Bütçeyi artır", "open", null, null])).toBeNull();
    expect(await h().failure(DECISION, [null, "Elle karar", "applied", "Kayıt arttı", "2026-12-30T10:00:00Z"])).toBeNull();
    expect(await h().failure(DECISION, [null, "K", "open", "x", null])).toBe("crm_growth_decisions_state_check");
    expect(await h().failure(DECISION, [null, "K", "applied", null, null])).toBe("crm_growth_decisions_state_check");
    expect(await h().failure(DECISION, [null, " ", "open", null, null])).toBe("crm_growth_decisions_title_check");
    expect(await h().failure(DECISION, [null, "K", "done", null, "2026-12-30T10:00:00Z"])).toMatch(/crm_growth_decisions_st/);
  });
});

describe("crm_growth_snapshots", () => {
  it("gün başına tek satır; ikinci yazım yok sayılır", async () => {
    const sql = "insert into crm_growth_snapshots (day, payload) values ('2026-12-30', $1::jsonb) on conflict (day) do nothing";
    await db.query(sql, ['{"a":1}']);
    await db.query(sql, ['{"a":2}']);
    expect(await h().one("select payload from crm_growth_snapshots")).toEqual({ payload: { a: 1 } });
    expect(await h().failure("insert into crm_growth_snapshots (day, payload) values ('2026-12-31', '[]')")).toBe("crm_growth_snapshots_payload_check");
  });
});

describe("otomatik okuma", () => {
  const LINK = "insert into crm_growth_arms (name, channel, external_id, link_tags) values ('Oto', 'google', $1, $2)";
  it("eski reklam elle eklenmiş sayılır; reklam kimliği tekil ve biçimli", async () => {
    expect(await h().one("select external_id, link_tags from crm_growth_arms where id = $1", [armId])).toEqual({ external_id: null, link_tags: [] });
    expect(await h().failure(LINK, ["google:456", ["a", "b"]])).toBeNull();
    expect(await h().failure(LINK, ["google:456", []])).toBe("crm_growth_arms_external_id_key");
    expect(await h().failure(LINK, ["tiktok:1", []])).toBe("crm_growth_arms_external_id_check");
    expect(await h().failure(LINK, ["meta:1", ["a", null]])).toBe("crm_growth_arms_link_tags_check");
  });

  it("ağ başına tek satır; başarısız okuma son başarılı anı silmez", async () => {
    const save = (columns: string, values: string, set: string) =>
      h().failure(`insert into crm_growth_sync (${columns}) values (${values}) on conflict (network) do update set ${set}`);
    expect(await save("network, state", "'meta', 'ok'", "state = excluded.state")).toBe("crm_growth_sync_ok_check");
    expect(await save("network, state, ok_at", "'meta', 'ok', '2026-12-30T10:00:00Z'", "state = excluded.state")).toBeNull();
    expect(await save("network, state", "'meta', 'unavailable'", "state = excluded.state")).toBeNull();
    expect(await h().one("select state, ok_at is not null as read from crm_growth_sync")).toEqual({ state: "unavailable", read: true });
    expect(await save("network, state", "'tiktok', 'unavailable'", "state = excluded.state")).toBe("crm_growth_sync_network_check");
  });
});

describe("yetkiler", () => {
  it("RLS açık; anon / authenticated erişemez; service_role silemez, fotoğrafı değiştiremez", async () => {
    const can = async (role: string, table: string, privilege: string) =>
      (await h().one<{ ok: boolean }>("select has_table_privilege($1, $2, $3) as ok", [role, `public.${table}`, privilege])).ok;
    for (const table of TABLES) {
      const r = await h().one<{ rls: boolean }>("select relrowsecurity as rls from pg_class where oid = $1::regclass", [`public.${table}`]);
      expect(r.rls, table).toBe(true);
      for (const role of ["anon", "authenticated"]) expect(await can(role, table, "select"), `${role} ${table}`).toBe(false);
      expect(await can("service_role", table, "select"), table).toBe(true);
      expect(await can("service_role", table, "insert"), table).toBe(true);
      expect(await can("service_role", table, "delete"), table).toBe(false);
    }
    expect(await can("service_role", "crm_growth_arm_days", "update")).toBe(true);
    expect(await can("service_role", "crm_growth_snapshots", "update")).toBe(false);
  });
});
