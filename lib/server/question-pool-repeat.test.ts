/** Otomatik onayda tekrar kalıp kuralı ve panele aktarım uçtan uca: CRM satırları bellekte, panel çağrıları sahte. */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown> & { id: string };
const store = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
const panel = vi.hoisted(() => ({ twinState: vi.fn(), upsert: vi.fn(), candidates: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("./audit", () => ({ recordAudit: vi.fn(), recordSystemAudit: vi.fn() }));
vi.mock("./edoras", () => ({
  getEdorasActiveTwinState: panel.twinState,
  upsertEdorasMiniTestQuestion: panel.upsert,
  findEdorasObjectiveCandidates: panel.candidates,
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdminClient: () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null;
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      const run = () => {
        const hit = store.rows.filter((row) => filters.every((f) => f(row)));
        if (patch) hit.forEach((row) => Object.assign(row, patch));
        return hit.map((row) => ({ ...row }));
      };
      const query = {
        select: () => query,
        update: (values: Record<string, unknown>) => ((patch = values), query),
        eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), query),
        neq: (key: string, value: unknown) => (filters.push((row) => row[key] !== value), query),
        is: (key: string, value: unknown) => (filters.push((row) => (row[key] ?? null) === value), query),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => resolve({ data: run(), error: null }),
      };
      return query;
    },
  }),
}));

import { applyQuestionAiReviews } from "./question-pool";

const NEW_ID = "00000000-0000-4000-8000-000000000001";
const TWIN_ID = "00000000-0000-4000-8000-000000000002";
const question = (id: string, over: Record<string, unknown> = {}): Row => ({
  id,
  source: "AIG",
  program: "yks",
  subject: "ÖSYM",
  objective_code: "AYT.MANTIK.K1183",
  model: "kalip-a",
  status: "PENDING",
  body: { stem: "Aşağıdakilerden hangisi doğrudur?", options: ["bir", "iki", "üç", "dört", "beş"], key: "A", explanation: null },
  ...over,
});
const flags = { autoApprove: true, autoReject: true, minConfidence: 0.9 };
const review = () => applyQuestionAiReviews({ model: "haiku", results: [{ id: NEW_ID, verdict: "ONAY", confidence: 0.95, reason: null }] }, flags);
const saved = () => store.rows.find((row) => row.id === NEW_ID)!;

beforeEach(() => {
  vi.clearAllMocks();
  panel.candidates.mockResolvedValue([]);
  panel.twinState.mockImplementation(async (ids: string[]) =>
    ids.length ? { twinCount: ids.length, targetCounts: [5] } : { twinCount: 0, targetCounts: [] },
  );
});

describe("ön incelemede tekrar kalıp", () => {
  it("aynı kalıp ve kazanımdan etkin soru varken onaylanmaz, nedeni yazılıp kuyrukta kalır", async () => {
    store.rows = [question(NEW_ID), question(TWIN_ID, { status: "APPROVED" })];
    expect(await review()).toMatchObject({ reviewed: 1, autoApproved: 0, failed: 0 });
    expect(panel.twinState).toHaveBeenCalledWith([TWIN_ID], "yks");
    expect(panel.upsert).not.toHaveBeenCalled();
    expect(saved()).toMatchObject({ status: "PENDING", ai_verdict: "BELIRSIZ" });
    expect(saved().ai_reason).toContain("aynı kalıp ve kazanımdan");
  });

  it.each([
    ["kalıp yeni", { status: "APPROVED", model: "kalip-b" }],
    ["kazanım farklı", { status: "APPROVED", objective_code: "AYT.MANTIK.K1184" }],
    ["ikizi reddedilmiş", { status: "REJECTED" }],
  ])("%s ise onaylanır", async (_name, twin) => {
    store.rows = [question(NEW_ID), question(TWIN_ID, twin)];
    expect(await review()).toMatchObject({ autoApproved: 1, failed: 0 });
    expect(saved().status).toBe("APPROVED");
  });

  it("konunun testi henüz açılmıyorsa ikizi olsa da onaylanır", async () => {
    store.rows = [question(NEW_ID), question(TWIN_ID, { status: "APPROVED" })];
    panel.twinState.mockResolvedValue({ twinCount: 1, targetCounts: [2] });
    expect(await review()).toMatchObject({ autoApproved: 1, failed: 0 });
  });

  it("panel okunamazsa onaylanmaz ve incelenmemiş kalır (sonraki gece yeniden denenir)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    store.rows = [question(NEW_ID), question(TWIN_ID, { status: "APPROVED" })];
    panel.twinState.mockRejectedValue(new Error("panel kapalı"));
    expect(await review()).toMatchObject({ reviewed: 0, autoApproved: 0, failed: 1 });
    expect(saved().status).toBe("PENDING");
    expect(saved().ai_reviewed_at).toBeUndefined();
  });
});

describe("panele aktarımda kazanım", () => {
  const matching = { objectiveId: 5027, source: "learning_objective", subjectLabel: "Matematik", program: "yks" };

  it("konusu kalıba göre elle verilmiş soru kazanımsız, doğru konuyla gider", async () => {
    store.rows = [question(NEW_ID, { objective_code: "MAT.9.1.4", model: "ardisik-basamak" })];
    panel.candidates.mockResolvedValue([matching]);
    expect(await review()).toMatchObject({ autoApproved: 1, failed: 0 });
    expect(panel.upsert).toHaveBeenCalledWith(expect.objectContaining({ objective_id: null, topic_id: 17, subject: "Matematik" }));
  });

  it("aynı kodlu başka kalıp kazanımına bağlanmaya devam eder", async () => {
    store.rows = [question(NEW_ID, { objective_code: "MAT.9.1.4" })];
    panel.candidates.mockResolvedValue([matching]);
    expect(await review()).toMatchObject({ autoApproved: 1, failed: 0 });
    expect(panel.upsert).toHaveBeenCalledWith(expect.objectContaining({ objective_id: 5027 }));
  });
});
