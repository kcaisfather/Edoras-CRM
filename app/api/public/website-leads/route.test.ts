import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const rows: { crm_leads: Row[]; crm_notes: Row[] } = { crm_leads: [], crm_notes: [] };

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdminClient: () => ({
    from: (table: "crm_leads" | "crm_notes") => ({
      select: () => ({
        eq: (_column: string, value: unknown) => ({
          maybeSingle: async () => ({
            data: rows[table].find((r) => r.external_submission_id === value) ? { id: "l1" } : null,
            error: null,
          }),
        }),
      }),
      insert: (row: Row) => {
        rows[table].push(row);
        return Object.assign(Promise.resolve({ error: null }), {
          select: () => ({ single: async () => ({ data: { id: "l1" }, error: null }) }),
        });
      },
    }),
  }),
}));

import { POST } from "./route";

const BODY = {
  submissionId: "11111111-1111-4111-8111-111111111111",
  form: "demo",
  organizationName: "Örnek Kurum",
  contactName: "Deneme Yetkili",
  contactEmail: "deneme@example.com",
  contactPhone: "0212 555 11 22",
  source: "gads-k-yazilim",
};
const send = (body: Row, secret = "test-secret") =>
  POST(new Request("http://localhost/api/public/website-leads", {
    method: "POST",
    headers: { "x-website-lead-secret": secret, "x-real-ip": Math.random().toString() },
    body: JSON.stringify(body),
  }));

describe("site talebi alımı", () => {
  beforeEach(() => {
    vi.stubEnv("WEBSITE_LEAD_INGEST_SECRET", "test-secret");
    rows.crm_leads = [];
    rows.crm_notes = [];
  });

  it("yanlış anahtarla hiçbir şey yazmaz", async () => {
    expect((await send(BODY, "yanlis")).status).toBe(401);
    expect(rows.crm_leads).toHaveLength(0);
  });

  it("tanınan telefonu adaya yazar, nota eklemez", async () => {
    expect((await send(BODY)).status).toBe(201);
    expect(rows.crm_leads[0]).toMatchObject({ contact_phone: "+902125551122", status: "ARANACAK", source: "EDORAS" });
    expect(rows.crm_notes[0].content).toBe("Web sitesi demo talebi\nKampanya kaynağı: gads-k-yazilim");
  });

  it.each(["444 1 234", "0212 555 11 22 dahili 4"])("tanınmayan telefon talebi düşürmez, nota yazılır: %s", async (phone) => {
    expect((await send({ ...BODY, contactPhone: phone })).status).toBe(201);
    expect(rows.crm_leads[0].contact_phone ?? null).toBeNull();
    expect(rows.crm_notes[0].content).toContain("Telefon (formda yazıldığı gibi): " + phone);
  });

  it("telefonsuz talep kabul edilir", async () => {
    expect((await send({ ...BODY, contactPhone: "" })).status).toBe(201);
    expect(rows.crm_notes[0].content).not.toContain("Telefon");
  });

  it("aynı gönderim ikinci kez aday açmaz", async () => {
    await send(BODY);
    expect((await send(BODY)).status).toBe(200);
    expect(rows.crm_leads).toHaveLength(1);
  });
});
