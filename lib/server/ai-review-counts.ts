import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { dbError } from "@/lib/api/server";
import { SOLVE_MISMATCH_REASON_PREFIX, type AiVerdict } from "@/lib/domain/ai-review/rules";

/** `BELIRSIZ_COZUM` yalnız soruda: BELİRSİZ'lerin alt kümesi (toplama eklenmez). */
export type AiCounts = { ONAY: number; RED: number; BELIRSIZ: number; NONE: number; BELIRSIZ_COZUM?: number };

/** Bekleyenlerin Haiku kararına göre sayısı (listenin 200 satır sınırından bağımsız: süzgeç düğmelerindeki sayılar). */
export async function countPendingByAiVerdict(table: "crm_question_pool" | "crm_flashcard_decks"): Promise<AiCounts> {
  const admin = getSupabaseAdminClient();
  const count = async (verdict: AiVerdict | null) => {
    let query = admin.from(table).select("id", { count: "exact", head: true }).eq("status", "PENDING");
    query = verdict === null ? query.is("ai_verdict", null) : query.eq("ai_verdict", verdict);
    const { count: n, error } = await query;
    if (error) throw dbError(error);
    return n ?? 0;
  };
  const solveMismatch = async () => {
    const { count: n, error } = await admin
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("status", "PENDING")
      .eq("ai_verdict", "BELIRSIZ")
      .like("ai_reason", `${SOLVE_MISMATCH_REASON_PREFIX}%`);
    if (error) throw dbError(error);
    return n ?? 0;
  };
  const [ONAY, RED, BELIRSIZ, NONE, BELIRSIZ_COZUM] = await Promise.all([
    count("ONAY"),
    count("RED"),
    count("BELIRSIZ"),
    count(null),
    table === "crm_question_pool" ? solveMismatch() : Promise.resolve(undefined),
  ]);
  return BELIRSIZ_COZUM === undefined ? { ONAY, RED, BELIRSIZ, NONE } : { ONAY, RED, BELIRSIZ, NONE, BELIRSIZ_COZUM };
}
