/**
 * Panel `mini_test_questions.variant_group` (Edoras migration 480, 05.12): aynı kalıptan üretilen AIG sorularının ortak
 * anahtarı. Kalıp adı üreticinin model adıdır (`crm_question_pool.model`, örn. "kok-denklem-iliskisi"). Panel bir
 * teste/düelloya önce farklı kalıplardan soru koyar. LLM sorusunun "model"i dil modelidir (kalıp değil) → null.
 */
export function variantGroupOf(source: string, model: string | null | undefined): string | null {
  const name = model?.trim();
  return source === "AIG" && name ? `aig:${name}` : null;
}
