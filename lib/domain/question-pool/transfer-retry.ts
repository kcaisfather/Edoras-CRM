import { autoAction, type AiVerdict, type AutoDecisionFlags } from "@/lib/domain/ai-review/rules";
import { aigTopicId } from "./aig-topic-map";
import { resolvePoolSubject } from "./objective-match";
import { OSYM_OBJECTIVE_MAP } from "./osym-objective-map";
import type { QuestionProgram } from "./rules";

/**
 * Aktarılamayan soruların yeniden denenmesi (24.12). Neden: panel konusu / kazanımı CRM'de sonradan tanımlanan kodun
 * soruları, tanım eklendiğinde kendiliğinden panele gitmez — gece ön incelemesi bir soruya yalnız BİR kez bakar
 * (`ai_reviewed_at` dolu satır yeniden işlenmez), onaylı ama aktarılamamış soru da olduğu gibi kalır. 24.12'de 99 kodun
 * 416 sorusu böyle bekliyordu. Buradaki kurallar "bu soru şimdi denenmeli mi" sorusunun veritabanına dokunmayan kısmı.
 */

export type RetryTarget = {
  source: "AIG" | "LLM";
  program: QuestionProgram;
  subject: string;
  objectiveCode: string | null;
  model: string | null;
};

/**
 * CRM sorunun panelde nereye yazılacağını panele sormadan biliyor mu (kazanım listesi ya da kalıbın konu tablosu)?
 * Bilmediği soru yeniden denenmez: her denemede onayla–geri al dönmesin, işlem kaydı dolmasın.
 */
export function hasKnownPanelTarget(question: RetryTarget): boolean {
  const code = question.objectiveCode;
  if (!code || question.program !== "yks" || !resolvePoolSubject(question.subject, code)) return false;
  if (OSYM_OBJECTIVE_MAP.has(code)) return true;
  return question.source === "AIG" && aigTopicId(code, question.model) !== undefined;
}

export type RetryPendingQuestion = RetryTarget & {
  aiVerdict: AiVerdict | null;
  aiConfidence: number | null;
  /** Gece ön incelemesi bu soruya baktı mı (`ai_reviewed_at`). */
  aiReviewed: boolean;
};

export type RetryPendingState = {
  /** Panelde satırı var (etkin ya da pasif): soru bir kez aktarılmış, sonra onayı geri alınmış demektir. */
  hasPanelRow: boolean;
  /** Bir yönetici onayını geri almış ya da içeriğini düzeltmiş: karar insanda kalır (ön inceleme eski içeriğe ait). */
  touchedByStaff: boolean;
  /** Mekanik kontrolün bulduğu sorun sayısı (`questionAutoCheckIssues`). */
  checkIssueCount: number;
};

/**
 * Bekleyen soru yeniden denemede kendiliğinden onaylanabilir mi? Gece kuralının aynısı (ONAY + eşik + bayrak + mekanik
 * kontrol), üstüne: yalnız kodla üretilen (AIG) soru, hiç aktarılmamış ve insan eli değmemiş olmalı.
 */
export function retryAutoApprovable(question: RetryPendingQuestion, flags: AutoDecisionFlags, state: RetryPendingState): boolean {
  if (question.source !== "AIG" || !question.aiReviewed) return false;
  if (question.aiVerdict === null || question.aiConfidence === null) return false;
  if (state.hasPanelRow || state.touchedByStaff || state.checkIssueCount > 0) return false;
  if (autoAction({ verdict: question.aiVerdict, confidence: question.aiConfidence }, flags, false) !== "approve") return false;
  return hasKnownPanelTarget(question);
}
