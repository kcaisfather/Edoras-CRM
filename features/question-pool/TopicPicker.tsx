"use client";

import { useState } from "react";

type TopicOption = { id: number; label: string };
type Choices = { suggested: TopicOption[]; others: TopicOption[]; currentTopicId: number | null };

const ERRORS: Record<string, string> = {
  QUESTION_NOT_IN_PANEL: "Soru panelde yok (aktarılamamış).",
  QUESTION_TOPIC_YKS_ONLY: "Konu yalnız YKS sorusunda seçilir.",
  QUESTION_TOPIC_INVALID: "Bu konu TYT/AYT kataloğunda yok.",
};

async function errorText(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
  const code = body?.error?.code;
  return (code && ERRORS[code]) || fallback;
}

/**
 * Onaylı YKS sorusunun paneldeki konusunu seçer (04.12). Seçenekler açılınca yüklenir: kazanımın bağlı konuları önce
 * ("Kazanımın konuları"), sonra TYT/AYT kataloğu. Konu AI Koç'u ve konu testini besler; kazanımı değiştirmez.
 */
export function TopicPicker({
  questionId,
  current,
  onSaved,
}: {
  questionId: string;
  current: { id: number; label: string } | null;
  onSaved: (topic: { id: number; label: string }) => void;
}) {
  const [choices, setChoices] = useState<Choices | null>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openPicker() {
    setOpen(true);
    setError(null);
    if (choices) return;
    setBusy(true);
    const res = await fetch(`/api/question-pool/${questionId}/topic`, { cache: "no-store" });
    setBusy(false);
    if (!res.ok) {
      setError(await errorText(res, "Konular yüklenemedi."));
      return;
    }
    const next = (await res.json()) as Choices;
    setChoices(next);
    const first = next.currentTopicId ?? (next.suggested.length === 1 ? next.suggested[0].id : null);
    setValue(first === null ? "" : String(first));
  }

  async function save() {
    const topicId = Number(value);
    if (!Number.isInteger(topicId) || topicId <= 0) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/question-pool/${questionId}/topic`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topicId }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await errorText(res, "Konu kaydedilemedi."));
      return;
    }
    const all = [...(choices?.suggested ?? []), ...(choices?.others ?? [])];
    onSaved({ id: topicId, label: all.find((o) => o.id === topicId)?.label ?? `Konu #${topicId}` });
    setOpen(false);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => void openPicker()} className="rounded-md border px-3 py-1.5 text-sm">
        {current ? "Konuyu değiştir" : "Konu seç"}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {choices ? (
        <select
          aria-label="Konu"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="max-w-full rounded-md border bg-background px-2 py-1.5 text-sm"
        >
          <option value="" disabled>
            Konu seçin
          </option>
          {choices.suggested.length ? (
            <optgroup label="Kazanımın konuları">
              {choices.suggested.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label="Tüm konular">
            {choices.others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </optgroup>
        </select>
      ) : (
        <span className="text-sm text-muted-foreground">{busy ? "Konular yükleniyor…" : null}</span>
      )}
      {choices ? (
        <button
          type="button"
          disabled={busy || !value || Number(value) === choices.currentTopicId}
          onClick={() => void save()}
          className="rounded-md bg-green-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          Kaydet
        </button>
      ) : null}
      <button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-md border px-3 py-1.5 text-sm">
        Vazgeç
      </button>
      {error ? <span className="text-sm text-red-700">{error}</span> : null}
    </div>
  );
}

/** "Onaylananlar" süzgeci: Tümü / Konusuz (panelde konusu boş YKS soruları). */
export function TopiclessFilter({ value, onChange }: { value: boolean; onChange: (next: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {[
        { option: false, label: "Tümü" },
        { option: true, label: "Konusuz" },
      ].map(({ option, label }) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === option}
          onClick={() => {
            if (option !== value) onChange(option);
          }}
          className={`rounded-md border px-3 py-1 ${value === option ? "bg-muted font-medium" : ""}`}
        >
          {label}
        </button>
      ))}
      {value ? (
        <span className="text-muted-foreground">
          Konusu olmayan soru AI Koç&apos;a yazılmaz ve konu testinde çıkmaz. Konu seçmek kazanımı değiştirmez.
        </span>
      ) : null}
    </div>
  );
}

/** Kart etiketi: paneldeki konu ya da "Konusuz". */
export function TopicBadge({ topic }: { topic: { label: string } | null }) {
  return topic ? (
    <span className="rounded bg-muted px-2 py-0.5 text-foreground">Konu: {topic.label}</span>
  ) : (
    <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900">Konusuz</span>
  );
}
