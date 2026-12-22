"use client";

import { useState } from "react";
import { questionAutoCheckIssues } from "@/lib/domain/question-pool/auto-check";
import type { QuestionEdit } from "@/lib/domain/question-pool/edit";

const LETTERS = ["A", "B", "C", "D", "E"] as const;
const FIELD = "w-full rounded-md border bg-background px-2 py-1.5 text-sm";

const ERROR_TEXT: Record<string, string> = {
  QUESTION_DUPLICATE: "Havuzda aynı soru zaten var; kaydedilmedi.",
  NOT_FOUND: "Soru artık beklemiyor; listeyi yenileyin.",
};

/** Bekleyen sorunun düzeltme formu. Onaylamaz: kaydedilen soru kuyrukta kalır, ayrıca onaylanır. */
export function QuestionEditor<T extends { body: object }>({
  questionId,
  initial,
  onSaved,
  onCancel,
}: {
  questionId: string;
  initial: QuestionEdit;
  onSaved: (question: T) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<QuestionEdit>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const issues = questionAutoCheckIssues(draft);
  const incomplete = !draft.stem.trim() || draft.options.some((o) => !o.trim());

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/question-pool/${questionId}/body`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(ERROR_TEXT[(data as { error?: { code?: string } } | null)?.error?.code ?? ""] ?? "Düzeltme kaydedilemedi.");
        return;
      }
      onSaved(data as T);
    } catch {
      setError("Düzeltme kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span>Soru metni</span>
        <textarea rows={6} maxLength={3000} className={FIELD} value={draft.stem} onChange={(e) => setDraft({ ...draft, stem: e.target.value })} />
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm">Şıklar (doğru cevabı işaretleyin)</legend>
        {LETTERS.map((letter, i) => (
          <div key={letter} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`key-${questionId}`}
              aria-label={`${letter} doğru cevap`}
              checked={draft.key === letter}
              onChange={() => setDraft({ ...draft, key: letter })}
            />
            <span>{letter})</span>
            <input
              aria-label={`${letter} şıkkı`}
              maxLength={600}
              className={FIELD}
              value={draft.options[i] ?? ""}
              onChange={(e) => setDraft({ ...draft, options: draft.options.map((o, j) => (j === i ? e.target.value : o)) })}
            />
          </div>
        ))}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>Açıklama</span>
        <textarea
          rows={5}
          maxLength={2000}
          className={FIELD}
          value={draft.explanation ?? ""}
          onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
        />
      </label>
      {issues.length ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Kontrol edin: {issues.join(", ")}.</p>
      ) : null}
      {error ? <p className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || incomplete}
          onClick={() => void save()}
          className="rounded-md bg-green-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {saving ? "Kaydediliyor…" : "Düzeltmeyi kaydet"}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50">
          Vazgeç
        </button>
      </div>
    </div>
  );
}
