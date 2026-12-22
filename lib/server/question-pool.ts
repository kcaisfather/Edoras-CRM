import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { HttpError, dbError, type StaffContext } from "@/lib/api/server";
import { isWellFormedBody, questionContentHash, type QuestionBody, type QuestionDifficulty, type QuestionProgram } from "@/lib/domain/question-pool/rules";
import { questionAutoCheckIssues } from "@/lib/domain/question-pool/auto-check";
import { matchPoolObjective, resolvePoolSubject } from "@/lib/domain/question-pool/objective-match";
import { variantGroupOf } from "@/lib/domain/question-pool/variant-group";
import { AIG_TOPIC_MAP } from "@/lib/domain/question-pool/aig-topic-map";
import { OSYM_OBJECTIVE_MAP } from "@/lib/domain/question-pool/osym-objective-map";
import { buildTopicChoices, topicLabel, type TopicChoices } from "@/lib/domain/question-pool/topic-choice";
import { applyQuestionEdit, changedQuestionFields } from "@/lib/domain/question-pool/edit";
import type { IngestBatchInput, QuestionDecisionInput, QuestionEditInput } from "@/lib/domain/question-pool/schemas";
import {
  autoAction,
  questionAutoRejectEligible,
  autoRejectNote,
  readAutoDecisionFlags,
  withAutoCheck,
  SOLVE_MISMATCH_REASON_PREFIX,
  type AiFilter,
  type AiReviewBatch,
  type AiVerdict,
  type AutoDecisionFlags,
} from "@/lib/domain/ai-review/rules";
import { recordAudit, recordSystemAudit } from "./audit";
import { createCompensator, type Compensator } from "./compensation";
import {
  deactivateEdorasMiniTestQuestion,
  findEdorasObjectiveCandidates,
  getEdorasMiniTestQuestionTopic,
  listEdorasActiveMiniTestTopics,
  listEdorasObjectiveTopicLinks,
  listEdorasTopiclessMiniTestQuestionIds,
  listEdorasYksCatalogTopics,
  setEdorasMiniTestQuestionTopic,
  upsertEdorasMiniTestQuestion,
} from "./edoras";

export type PoolQuestion = {
  id: string;
  source: "AIG" | "LLM";
  program: QuestionProgram;
  subject: string;
  objectiveCode: string | null;
  model: string;
  runDate: string;
  body: QuestionBody;
  difficulty: QuestionDifficulty | null;
  createdAt: string;
  aiVerdict: AiVerdict | null;
  aiConfidence: number | null;
  aiReason: string | null;
  autoReviewed: boolean;
};

export type IngestResult = {
  alreadyRun: boolean;
  inserted: number;
  skippedDuplicate: number;
  rejectedByCheck: number;
};

const POOL_COLUMNS =
  "id, source, program, subject, objective_code, model, run_date, body, difficulty, created_at, ai_verdict, ai_confidence, ai_reason, auto_reviewed";

type PoolRow = {
  id: string;
  source: "AIG" | "LLM";
  program: QuestionProgram;
  subject: string;
  objective_code: string | null;
  model: string;
  run_date: string;
  body: QuestionBody;
  difficulty: QuestionDifficulty | null;
  created_at: string;
  ai_verdict: AiVerdict | null;
  ai_confidence: number | null;
  ai_reason: string | null;
  auto_reviewed: boolean;
};

const toDto = (row: PoolRow): PoolQuestion => ({
  id: row.id,
  source: row.source,
  program: row.program,
  subject: row.subject,
  objectiveCode: row.objective_code,
  model: row.model,
  runDate: row.run_date,
  body: row.body,
  difficulty: row.difficulty,
  createdAt: row.created_at,
  aiVerdict: row.ai_verdict,
  aiConfidence: row.ai_confidence,
  aiReason: row.ai_reason,
  autoReviewed: row.auto_reviewed,
});

/**
 * Gece partisini yazar. İdempotent: aynı (gece, kaynak) ikinci kez gelirse hiçbir şey yazılmaz (`alreadyRun`).
 * Çalışma satırı ÖNCE açılır; eşzamanlı iki çağrıda biri 23505 alır ve yazmaz — iki kez üretilen soru girmez.
 */
export async function ingestQuestionBatch(input: IngestBatchInput): Promise<IngestResult> {
  const admin = getSupabaseAdminClient();

  const { data: run, error: runError } = await admin
    .from("crm_question_pool_runs")
    .insert({ run_date: input.run_date, source: input.source, requested: input.requested })
    .select("id")
    .maybeSingle();
  if (runError) {
    if ((runError as { code?: string }).code === "23505") {
      return { alreadyRun: true, inserted: 0, skippedDuplicate: 0, rejectedByCheck: 0 };
    }
    throw dbError(runError);
  }

  const rowsByHash = new Map<string, Record<string, unknown>>();
  let rejectedByCheck = 0;
  for (const item of input.items) {
    if (item.source !== input.source || !isWellFormedBody(item.body)) {
      rejectedByCheck++;
      continue;
    }
    const hash = questionContentHash(item.source, item.subject, item.body);
    if (rowsByHash.has(hash)) continue;
    rowsByHash.set(hash, {
      source: item.source,
      program: item.program,
      subject: item.subject,
      objective_code: item.objective_code,
      model: item.model,
      run_date: input.run_date,
      body: item.body,
      difficulty: item.difficulty ?? null,
      content_hash: hash,
    });
  }

  const rows = [...rowsByHash.values()];
  let inserted = 0;
  if (rows.length) {
    const { data, error } = await admin
      .from("crm_question_pool")
      .upsert(rows, { onConflict: "content_hash", ignoreDuplicates: true })
      .select("id");
    if (error) {
      await admin.from("crm_question_pool_runs").update({ error_code: "INSERT_FAILED", finished_at: new Date().toISOString() }).eq("id", run?.id ?? "");
      throw dbError(error);
    }
    inserted = data?.length ?? 0;
  }

  const skippedDuplicate = rows.length - inserted;
  await admin
    .from("crm_question_pool_runs")
    .update({
      inserted,
      skipped_duplicate: skippedDuplicate,
      rejected_by_check: rejectedByCheck,
      finished_at: new Date().toISOString(),
    })
    .eq("id", run?.id ?? "");

  return { alreadyRun: false, inserted, skippedDuplicate, rejectedByCheck };
}

export const EXISTING_STEMS_MAX_CODES = 20;
export const EXISTING_STEMS_PER_CODE = 20;
const EXISTING_STEM_MAX_CHARS = 400;

/**
 * Gece üreticisi için (04.12): verilen kazanım kodlarındaki bekleyen + onaylı LLM sorularının kökleri, kod başına en yeni
 * `EXISTING_STEMS_PER_CODE`. Üretici aynı kazanımı 2 gece üretir; ikinci gece bunları görüp aynı fikri tekrar etmez.
 * Reddedilenler dönmez (fikir iyi, yazım kötü olabilir). Kök 400 karakterde kesilir; şık/anahtar dönmez.
 */
export async function listExistingStemsByObjective(codes: string[]): Promise<{ objectiveCode: string; stem: string }[]> {
  const unique = [...new Set(codes.map((code) => code.trim()).filter(Boolean))].slice(0, EXISTING_STEMS_MAX_CODES);
  if (unique.length === 0) return [];
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_question_pool")
    .select("objective_code, stem:body->>stem")
    .eq("source", "LLM")
    .in("status", ["PENDING", "APPROVED"])
    .in("objective_code", unique)
    .order("created_at", { ascending: false })
    .limit(unique.length * EXISTING_STEMS_PER_CODE * 3);
  if (error) throw dbError(error);
  const perCode = new Map<string, number>();
  const out: { objectiveCode: string; stem: string }[] = [];
  for (const row of (data ?? []) as { objective_code: string | null; stem: string | null }[]) {
    if (!row.objective_code || !row.stem) continue;
    const count = perCode.get(row.objective_code) ?? 0;
    if (count >= EXISTING_STEMS_PER_CODE) continue;
    perCode.set(row.objective_code, count + 1);
    out.push({ objectiveCode: row.objective_code, stem: row.stem.slice(0, EXISTING_STEM_MAX_CHARS) });
  }
  return out;
}

/** Onay kuyruğu: bekleyen sorular, en yeni önce. */
export async function listPendingQuestions(limit = 200, ai?: AiFilter): Promise<PoolQuestion[]> {
  let query = getSupabaseAdminClient().from("crm_question_pool").select(POOL_COLUMNS).eq("status", "PENDING");
  if (ai === "NONE") query = query.is("ai_verdict", null);
  else if (ai === "BELIRSIZ_COZUM") query = query.eq("ai_verdict", "BELIRSIZ").like("ai_reason", `${SOLVE_MISMATCH_REASON_PREFIX}%`);
  else if (ai) query = query.eq("ai_verdict", ai);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
  if (error) throw dbError(error);
  return ((data ?? []) as PoolRow[]).map(toDto);
}

export type ApprovedQuestion = PoolQuestion & {
  /** Soru Mini Test'te öğrenciye açık. */
  inPanel: boolean;
  /** Paneldeki konu (478); boş = konusuz (AI Koç'a yazılmaz, konu testinde çıkmaz). Yalnız `inPanel` iken anlamlı. */
  panelTopic: { id: number; label: string } | null;
};

/**
 * Onaylananlar, son onay önce. `topicless`: yalnız panelde etkin ama konusu boş YKS soruları (04.12 — elle konu seçimi;
 * kimlikler panelden gelir, CRM'de konu tutulmaz).
 */
export async function listApprovedQuestions(limit = 200, options: { topicless?: boolean } = {}): Promise<ApprovedQuestion[]> {
  let query = getSupabaseAdminClient().from("crm_question_pool").select(POOL_COLUMNS).eq("status", "APPROVED");
  if (options.topicless) {
    const ids = (await listEdorasTopiclessMiniTestQuestionIds()).slice(0, limit);
    if (ids.length === 0) return [];
    query = query.in("id", ids);
  }
  const { data, error } = await query.order("reviewed_at", { ascending: false }).limit(limit);
  if (error) throw dbError(error);
  const rows = (data ?? []) as PoolRow[];
  const [panelTopics, catalog] = await Promise.all([
    listEdorasActiveMiniTestTopics(rows.map((row) => row.id)),
    // Katalog yalnız etiket içindir: okunamazsa liste kimlikle ("Konu #12") açılır.
    listEdorasYksCatalogTopics().catch((catalogError: unknown) => {
      console.error("[question-pool] konu kataloğu okunamadı", catalogError instanceof Error ? catalogError.message : catalogError);
      return [];
    }),
  ]);
  const byId = new Map(catalog.map((topic) => [topic.id, topic]));
  return rows.map((row) => {
    const topicId = panelTopics.get(row.id) ?? null;
    const topic = topicId === null ? undefined : byId.get(topicId);
    return {
      ...toDto(row),
      inPanel: panelTopics.has(row.id),
      panelTopic: topicId === null ? null : { id: topicId, label: topic ? topicLabel(topic) : `Konu #${topicId}` },
    };
  });
}

/** Konu seçimi yalnız panelde satırı olan onaylı YKS sorusunda (LGS'nin TYT/AYT kataloğu yok). */
async function requireTopicEditable(id: string): Promise<{ row: PoolRow; objectiveId: number | null; topicId: number | null }> {
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_question_pool")
    .select(POOL_COLUMNS)
    .eq("id", id)
    .eq("status", "APPROVED")
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");
  const row = data as PoolRow;
  if (row.program !== "yks") throw new HttpError(409, "QUESTION_TOPIC_YKS_ONLY");
  const panel = await getEdorasMiniTestQuestionTopic(id);
  if (!panel) throw new HttpError(409, "QUESTION_NOT_IN_PANEL");
  return { row, objectiveId: panel.objectiveId, topicId: panel.topicId };
}

/** Konu seçenekleri: kazanımın bağlı konuları önce, sonra katalog. */
export async function getQuestionTopicChoices(id: string): Promise<TopicChoices & { currentTopicId: number | null }> {
  const { objectiveId, topicId } = await requireTopicEditable(id);
  const [catalog, links] = await Promise.all([
    listEdorasYksCatalogTopics(),
    objectiveId === null ? Promise.resolve([]) : listEdorasObjectiveTopicLinks(objectiveId),
  ]);
  return { ...buildTopicChoices(catalog, links), currentTopicId: topicId };
}

/** Konuyu panelde yazar. Konu ortak TYT/AYT kataloğunda olmalı. */
export async function setQuestionTopic(id: string, topicId: number, staff: StaffContext): Promise<{ topicId: number }> {
  const { row, topicId: previousTopicId } = await requireTopicEditable(id);
  const catalog = await listEdorasYksCatalogTopics();
  if (!catalog.some((topic) => topic.id === topicId)) throw new HttpError(400, "QUESTION_TOPIC_INVALID");
  if (!(await setEdorasMiniTestQuestionTopic(id, topicId))) throw new HttpError(409, "QUESTION_NOT_IN_PANEL");
  await recordAudit(staff, {
    action: "QUESTION_TOPIC_SET",
    entityType: "question",
    entityId: id,
    entityLabel: row.objective_code,
    details: { topicId, previousTopicId },
  });
  return { topicId };
}

export type PanelTransfer = "transferred" | "ambiguous" | "not_found";

/**
 * Eşleşmeyen soru onaylı kalır ama panele gitmez. `meta` (dayanak soru, çeldirici kökenleri) panele HİÇ gitmez.
 * Sınav üreticiden gelir (`row.program`): adaylar onunla süzülür ve panele aynen yazılır; CRM sınavı tahmin etmez.
 * Kazanımı eşleşmeyen ÖSYM AIG kodu konusu biliniyorsa (`AIG_TOPIC_MAP`) kazanımsız, konulu aktarılır (04.12).
 */
async function transferToPanel(row: PoolRow): Promise<PanelTransfer> {
  const subject = resolvePoolSubject(row.subject, row.objective_code);
  if (!subject || !row.objective_code) return "not_found";
  // ÖSYM eşleme listesi yalnız YKS kodları içerir.
  const mappedId = row.program === "yks" ? OSYM_OBJECTIVE_MAP.get(row.objective_code) : undefined;
  const match = mappedId
    ? ({ kind: "matched", objectiveId: mappedId } as const)
    : matchPoolObjective(subject, await findEdorasObjectiveCandidates(row.objective_code), row.program);
  const topicOnly = match.kind !== "matched" && row.program === "yks" ? AIG_TOPIC_MAP.get(row.objective_code) : undefined;
  if (match.kind !== "matched" && topicOnly === undefined) return match.kind;
  await upsertEdorasMiniTestQuestion({
    crm_question_id: row.id,
    objective_id: match.kind === "matched" ? match.objectiveId : null,
    ...(topicOnly !== undefined ? { topic_id: topicOnly } : {}),
    variant_group: variantGroupOf(row.source, row.model),
    program: row.program,
    subject,
    stem: row.body.stem,
    options: row.body.options,
    answer_key: row.body.key,
    explanation: row.body.explanation,
    difficulty: row.difficulty,
  });
  return "transferred";
}

async function rollbackOrLog(compensator: Compensator, context: string): Promise<void> {
  const failed = await compensator.rollback();
  if (failed.length) console.error(`[question-pool] ${context}: geri alınamadı: ${failed.join(", ")}`);
}

/**
 * Onay/red. Yalnız bekleyen satır karar alır: ikinci karar 404 döner (yanlışlıkla çift tıklama ya da eski sekme).
 * Onayda soru panele de yazılır; panel yazımı düşerse CRM kararı geri alınır, iki veritabanı ayrışmaz.
 */
export async function decideQuestion(
  id: string,
  input: QuestionDecisionInput,
  staff: StaffContext
): Promise<PoolQuestion & { panelTransfer: PanelTransfer | null }> {
  return decideCore(id, input, { kind: "staff", staff });
}

/** Karar veren: insan (CRM yöneticisi) ya da gece ön incelemesi (Haiku; `reviewed_by` boş, `auto_reviewed` true). */
type Actor = { kind: "staff"; staff: StaffContext } | { kind: "ai"; model: string };

async function decideCore(
  id: string,
  input: QuestionDecisionInput,
  actor: Actor
): Promise<PoolQuestion & { panelTransfer: PanelTransfer | null }> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("crm_question_pool")
    .update({
      status: input.decision,
      reviewed_by: actor.kind === "staff" ? actor.staff.userId : null,
      auto_reviewed: actor.kind === "ai",
      reviewed_at: new Date().toISOString(),
      review_note: input.review_note,
      ...(input.difficulty ? { difficulty: input.difficulty } : {}),
    })
    .eq("id", id)
    .eq("status", "PENDING")
    .select(POOL_COLUMNS)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");
  const row = data as PoolRow;

  let panelTransfer: PanelTransfer | null = null;
  if (input.decision === "APPROVED") {
    const compensator = createCompensator();
    compensator.push("onay", async () => {
      const { error: undoError } = await admin
        .from("crm_question_pool")
        .update({ status: "PENDING", reviewed_by: null, auto_reviewed: false, reviewed_at: null, review_note: null })
        .eq("id", id)
        .eq("status", "APPROVED");
      if (undoError) throw undoError;
    });
    try {
      panelTransfer = await transferToPanel(row);
    } catch (transferError) {
      await rollbackOrLog(compensator, id);
      throw transferError;
    }
  }

  const entry = {
    action: "QUESTION_DECIDED",
    entityType: "question",
    entityId: id,
    entityLabel: row.objective_code,
    details: { decision: input.decision, panelTransfer },
  } as const;
  if (actor.kind === "staff") await recordAudit(actor.staff, entry);
  else await recordSystemAudit({ ...entry, details: { ...entry.details, auto: true, model: actor.model } }, "Haiku ön inceleme");
  return { ...toDto(row), panelTransfer };
}

/**
 * Bekleyen sorunun içeriğini düzeltir (22.12). Onaylı soruya dokunmaz: önce onay geri alınır, düzeltilir, yeniden onaylanır;
 * panel satırı onayda aynı kimlikle güncellenir. İçerik özeti yeniden hesaplanır; havuzda aynısı varsa 409. Ön inceleme
 * rozeti silinmez: silinseydi soru gece yeniden incelenip insana sorulmadan onaylanabilirdi.
 */
export async function editPendingQuestion(id: string, input: QuestionEditInput, staff: StaffContext): Promise<PoolQuestion> {
  const admin = getSupabaseAdminClient();
  const { data: current, error: readError } = await admin
    .from("crm_question_pool")
    .select(POOL_COLUMNS)
    .eq("id", id)
    .eq("status", "PENDING")
    .maybeSingle();
  if (readError) throw dbError(readError);
  if (!current) throw new HttpError(404, "NOT_FOUND");
  const before = current as PoolRow;

  const fields = changedQuestionFields(before.body, input);
  if (!fields.length) return toDto(before);

  const body = applyQuestionEdit(before.body, input);
  const { data, error } = await admin
    .from("crm_question_pool")
    .update({ body, content_hash: questionContentHash(before.source, before.subject, body) })
    .eq("id", id)
    .eq("status", "PENDING")
    .select(POOL_COLUMNS)
    .maybeSingle();
  if ((error as { code?: string } | null)?.code === "23505") throw new HttpError(409, "QUESTION_DUPLICATE");
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");

  await recordAudit(staff, {
    action: "QUESTION_EDITED",
    entityType: "question",
    entityId: id,
    entityLabel: before.objective_code,
    details: { fields: fields.join(", ") },
  });
  return toDto(data as PoolRow);
}

/** Onayı geri alır: soru kuyruğa döner, panelde pasifleşir (silinmez). Onaylı olmayan satır 404. */
export async function revokeQuestionApproval(id: string, staff: StaffContext): Promise<PoolQuestion> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("crm_question_pool")
    .update({ status: "PENDING", reviewed_by: null, auto_reviewed: false, reviewed_at: null, review_note: null })
    .eq("id", id)
    .eq("status", "APPROVED")
    .select(POOL_COLUMNS)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new HttpError(404, "NOT_FOUND");
  const row = data as PoolRow;

  const compensator = createCompensator();
  compensator.push("onay geri alma", async () => {
    const { error: undoError } = await admin
      .from("crm_question_pool")
      .update({ status: "APPROVED", reviewed_by: staff.userId, reviewed_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "PENDING");
    if (undoError) throw undoError;
  });
  try {
    await deactivateEdorasMiniTestQuestion(id);
  } catch (panelError) {
    await rollbackOrLog(compensator, id);
    throw panelError;
  }

  await recordAudit(staff, {
    action: "QUESTION_APPROVAL_REVOKED",
    entityType: "question",
    entityId: id,
    entityLabel: row.objective_code,
  });
  return toDto(row);
}

// ---------------------------------------------------------------------------------------------------------------------
// Gece ön incelemesi (Haiku). Gece işi denetlenmemiş bekleyenleri çeker, sonucu yazar. Bayraklar kapalıyken yalnız rozet.
// ---------------------------------------------------------------------------------------------------------------------

export type AiQuestionTodo = {
  id: string;
  source: "AIG" | "LLM";
  program: QuestionProgram;
  subject: string;
  objectiveCode: string | null;
  body: QuestionBody;
};

type TodoRow = Pick<PoolRow, "id" | "source" | "program" | "subject" | "objective_code" | "body">;

/** Henüz denetlenmemiş bekleyen sorular (en eski önce: kuyruk sırasıyla erir). `meta` kazanım metni için yeter. */
export async function listQuestionsForAiReview(limit = 100): Promise<AiQuestionTodo[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("crm_question_pool")
    .select("id, source, program, subject, objective_code, body")
    .eq("status", "PENDING")
    .is("ai_reviewed_at", null)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw dbError(error);
  return ((data ?? []) as TodoRow[]).map((row) => ({
    id: row.id,
    source: row.source,
    program: row.program,
    subject: row.subject,
    objectiveCode: row.objective_code,
    body: row.body,
  }));
}

export type AiReviewResult = {
  reviewed: number;
  skipped: number;
  autoApproved: number;
  autoRejected: number;
  approveNotTransferred: number;
  failed: number;
};

/** Onaylanan ama panele geçmeyen (eşleşmeyen kazanım) soru insanda kalmalı: otomatik onay geri alınır. */
async function undoAutoApproval(id: string): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from("crm_question_pool")
    .update({ status: "PENDING", reviewed_by: null, auto_reviewed: false, reviewed_at: null, review_note: null })
    .eq("id", id)
    .eq("status", "APPROVED");
  if (error) throw error;
}

export async function applyQuestionAiReviews(
  batch: AiReviewBatch,
  flags: AutoDecisionFlags = readAutoDecisionFlags(process.env)
): Promise<AiReviewResult> {
  const admin = getSupabaseAdminClient();
  const result: AiReviewResult = { reviewed: 0, skipped: 0, autoApproved: 0, autoRejected: 0, approveNotTransferred: 0, failed: 0 };
  for (const reviewed of batch.results) {
    let item = reviewed;
    try {
      // Mekanik kontrol karardan ÖNCE: açıklaması yanlış şıkkı gösteren ya da formülü bozuk soru kendiliğinden onaylanmaz.
      if (reviewed.verdict === "ONAY") {
        const { data: row, error: bodyError } = await admin.from("crm_question_pool").select("body").eq("id", reviewed.id).maybeSingle();
        if (bodyError) throw bodyError;
        if (row) item = withAutoCheck(reviewed, questionAutoCheckIssues((row as { body: QuestionBody }).body));
      }
      const { data, error } = await admin
        .from("crm_question_pool")
        .update({
          ai_verdict: item.verdict,
          ai_confidence: item.confidence,
          ai_reason: item.reason,
          ai_model: batch.model,
          ai_reviewed_at: new Date().toISOString(),
        })
        .eq("id", item.id)
        .eq("status", "PENDING")
        .is("ai_reviewed_at", null)
        .select("id, source")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        result.skipped++;
        continue;
      }
      result.reviewed++;
      // Zorluk tahmini yalnız boş satıra yazılır (üreticinin ya da yöneticinin değeri ezilmez); karardan ÖNCE ki
      // otomatik onay panele etiketli gitsin.
      if (item.difficulty) {
        const { error: difficultyError } = await admin
          .from("crm_question_pool")
          .update({ difficulty: item.difficulty })
          .eq("id", item.id)
          .is("difficulty", null);
        if (difficultyError) throw difficultyError;
      }
      // Otomatik RED yalnız dil modeli (LLM) sorularında; kodla üretilen (AIG) sorular rozet kalır, karar insanda.
      const action = autoAction(item, flags, questionAutoRejectEligible((data as { source: "AIG" | "LLM" }).source));
      if (action === "reject") {
        await decideCore(item.id, { decision: "REJECTED", review_note: autoRejectNote(item.reason) }, { kind: "ai", model: batch.model });
        result.autoRejected++;
      } else if (action === "approve") {
        const decided = await decideCore(item.id, { decision: "APPROVED", review_note: null }, { kind: "ai", model: batch.model });
        if (decided.panelTransfer === "transferred") result.autoApproved++;
        else {
          await undoAutoApproval(item.id);
          result.approveNotTransferred++;
        }
      }
    } catch (itemError) {
      console.error(`[question-pool] ön inceleme yazılamadı: ${reviewed.id}`, itemError);
      result.failed++;
    }
  }
  return result;
}
