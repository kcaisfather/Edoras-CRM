import type { QuestionBody } from "./rules";

export type QuestionEdit = Pick<QuestionBody, "stem" | "options" | "key" | "explanation">;

export const QUESTION_EDIT_FIELDS = ["stem", "options", "key", "explanation"] as const;

/** Düzeltmenin gerçekten değiştirdiği alanlar; boş = değişiklik yok. */
export function changedQuestionFields(before: QuestionBody, edit: QuestionEdit): (typeof QUESTION_EDIT_FIELDS)[number][] {
  return QUESTION_EDIT_FIELDS.filter((field) => JSON.stringify(before[field] ?? null) !== JSON.stringify(edit[field] ?? null));
}

/**
 * Düzeltilmiş gövde. Dayanak bilgisi (`meta`) korunur; şıklar ya da cevap değiştiyse şık sırasına bağlı çeldirici
 * kökenleri artık yanlış şıkkı anlatacağı için düşer.
 */
export function applyQuestionEdit(before: QuestionBody, edit: QuestionEdit): QuestionBody {
  const changed = changedQuestionFields(before, edit);
  const next: QuestionBody = { ...before, stem: edit.stem, options: edit.options, key: edit.key, explanation: edit.explanation };
  if (before.meta && (changed.includes("options") || changed.includes("key"))) {
    const { option_origins: _dropped, ...meta } = before.meta;
    void _dropped;
    next.meta = meta;
  }
  return next;
}
