"use client";

import { useCallback, useEffect, useState } from "react";
import { QuestionEditor } from "./QuestionEditor";
import { QuestionObjections } from "./QuestionObjections";
import { TopicBadge, TopicPicker, TopiclessFilter } from "./TopicPicker";
import { TransferRetryBar } from "./TransferRetryBar";
import { AiReviewBadge, AiReviewFilterBar, AiReviewNote, type AiCounts, type AiFilterValue } from "@/features/ai-review";

type Difficulty = "easy" | "medium" | "hard";
const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Kolay", medium: "Orta", hard: "Zor" };

type PoolQuestion = {
  id: string;
  source: "AIG" | "LLM";
  program: "yks" | "lgs";
  subject: string;
  objectiveCode: string | null;
  model: string;
  runDate: string;
  body: {
    stem: string;
    options: string[];
    key: "A" | "B" | "C" | "D" | "E";
    explanation: string | null;
    meta?: {
      reference_question?: string | null;
      objective_text?: string | null;
      form?: string | null;
      course?: string | null;
      option_origins?: string[];
      params?: Record<string, string | number | boolean>;
    };
  };
  createdAt: string;
  difficulty: Difficulty | null;
  aiVerdict: "ONAY" | "RED" | "BELIRSIZ" | null;
  aiConfidence: number | null;
  aiReason: string | null;
  autoReviewed: boolean;
  inPanel?: boolean;
  /** Yalnız "Onaylananlar": paneldeki konu (478); boş = konusuz, AI Koç'a yazılmaz. */
  panelTopic?: { id: number; label: string } | null;
};

const TRANSFER_NOTICE: Record<string, string> = {
  not_found: "Soru onaylandı ama panele aktarılamadı: kazanımı panelde bulunamadı.",
  ambiguous: "Soru onaylandı ama panele aktarılamadı: kazanım kodu birden çok kazanıma uyuyor.",
};

const FORM_LABEL: Record<string, string> = {
  oncullu: "Öncüllü",
  sayisal: "Sayısal",
  siralama: "Sıralamalı",
  girisli: "Girişli",
};

// rules.ts node:crypto kullandığı için istemciye taşınmaz; harfler burada tekrar edilir.
const QUESTION_LETTERS = ["A", "B", "C", "D", "E"] as const;

const SOURCE_LABEL = { AIG: "Kod (AIG)", LLM: "Dil modeli" } as const;

/**
 * Gece sorularının onay ekranı. Öğretmen kapısı yok: yönetici tek tek onaylar ya da reddeder. Onaylanan soru panele
 * (Mini Test) aktarılır, reddedilen bir daha gösterilmez. "Onaylananlar"da onay geri alınır: soru kuyruğa döner.
 */
export function QuestionPoolReview() {
  const [view, setView] = useState<"pending" | "approved" | "objections">("pending");
  const [items, setItems] = useState<PoolQuestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiFilter, setAiFilter] = useState<AiFilterValue>("ALL");
  const [counts, setCounts] = useState<AiCounts | null>(null);
  const [picked, setPicked] = useState<Record<string, Difficulty>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [topiclessOnly, setTopiclessOnly] = useState(false); // "Onaylananlar"da yalnız konusuz YKS soruları (04.12)

  const load = useCallback(async () => {
    const approvedUrl = topiclessOnly ? "/api/question-pool?status=approved&topic=none" : "/api/question-pool?status=approved";
    const url = view === "approved" ? approvedUrl : aiFilter === "ALL" ? "/api/question-pool" : `/api/question-pool?ai=${aiFilter}`;
    const res = await fetch(url, { cache: "no-store" });
    setError(null);
    if (!res.ok) {
      setError(res.status === 403 ? "Bu ekran yalnız yöneticiler içindir." : "Sorular yüklenemedi.");
      setItems([]);
      return;
    }
    setItems((await res.json()) as PoolQuestion[]);
  }, [view, aiFilter, topiclessOnly]);

  const loadCounts = useCallback(async () => {
    const res = await fetch("/api/question-pool?summary=1", { cache: "no-store" });
    if (res.ok) setCounts((await res.json()) as AiCounts);
  }, []);

  useEffect(() => {
    if (view === "objections") return; // itirazlar kendi bileşeninde yüklenir
    void load();
    if (view === "pending") void loadCounts();
  }, [load, loadCounts, view]);

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    setBusyId(id);
    const res = await fetch(`/api/question-pool/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, difficulty: picked[id] }),
    });
    setBusyId(null);
    if (!res.ok) {
      setError("Karar kaydedilemedi. Soru zaten karara bağlanmış olabilir; listeyi yenileyin.");
      return;
    }
    const { panelTransfer } = (await res.json()) as { panelTransfer: string | null };
    setNotice(panelTransfer ? (TRANSFER_NOTICE[panelTransfer] ?? null) : null);
    setItems((prev) => (prev ?? []).filter((q) => q.id !== id));
    void loadCounts();
  }

  async function revoke(id: string) {
    setBusyId(id);
    const res = await fetch(`/api/question-pool/${id}/revoke`, { method: "POST" });
    setBusyId(null);
    if (!res.ok) {
      setError("Onay geri alınamadı; listeyi yenileyin.");
      return;
    }
    setItems((prev) => (prev ?? []).filter((q) => q.id !== id));
  }

  function switchView(next: "pending" | "approved" | "objections") {
    if (next === view) return;
    setItems(null); // eski listenin satırları yeni sekmenin düğmeleriyle görünmesin
    setNotice(null);
    setEditingId(null);
    setView(next);
  }

  function topicSaved(id: string, topic: { id: number; label: string }) {
    // Konusuz süzgecinde konusu seçilen soru listeden çıkar; "Tümü"nde etiketi güncellenir.
    setItems((prev) =>
      topiclessOnly ? (prev ?? []).filter((q) => q.id !== id) : (prev ?? []).map((q) => (q.id === id ? { ...q, panelTopic: topic } : q)),
    );
  }

  const notInPanel = view === "approved" ? (items ?? []).filter((q) => !q.inPanel).length : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Soru onayı</h1>
          <p className="text-sm text-muted-foreground">Gece üretilen sorular. Onaylananlar Mini Test&apos;e aktarılır.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-pressed={view === "pending"}
            onClick={() => switchView("pending")}
            className={`rounded-md border px-3 py-1.5 text-sm ${view === "pending" ? "bg-muted font-medium" : ""}`}
          >
            Bekleyenler
          </button>
          <button
            type="button"
            aria-pressed={view === "approved"}
            onClick={() => switchView("approved")}
            className={`rounded-md border px-3 py-1.5 text-sm ${view === "approved" ? "bg-muted font-medium" : ""}`}
          >
            Onaylananlar
          </button>
          <button
            type="button"
            aria-pressed={view === "objections"}
            onClick={() => switchView("objections")}
            className={`rounded-md border px-3 py-1.5 text-sm ${view === "objections" ? "bg-muted font-medium" : ""}`}
          >
            İtirazlar
          </button>
          <button type="button" onClick={() => void load()} className="rounded-md border px-3 py-1.5 text-sm">
            Yenile
          </button>
        </div>
      </header>

      {view === "objections" ? (
        <QuestionObjections />
      ) : (
        <>
      {view === "pending" ? (
        <AiReviewFilterBar
          value={aiFilter}
          counts={counts}
          onChange={(next) => {
            if (next === aiFilter) return;
            setItems(null);
            setAiFilter(next);
          }}
        />
      ) : null}
      {view === "approved" ? (
        <TopiclessFilter
          value={topiclessOnly}
          onChange={(next) => {
            setItems(null);
            setTopiclessOnly(next);
          }}
        />
      ) : null}

      {view === "pending" ? (
        <TransferRetryBar
          onStart={() => {
            setError(null);
            setNotice(null);
          }}
          onDone={(message, interrupted) => {
            if (interrupted) setError("Yeniden deneme yarıda kaldı; düğmeye tekrar basabilirsiniz.");
            setNotice(message);
            void load();
            void loadCounts();
          }}
        />
      ) : null}

      {error ? <p className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {notice ? <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{notice}</p> : null}
      {notInPanel > 0 ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {notInPanel} onaylı soru kazanım eşleşmediği için öğrenciye gitmiyor.
        </p>
      ) : null}

      {items === null ? <p className="text-sm text-muted-foreground">Yükleniyor…</p> : null}
      {items && items.length === 0 && !error ? (
        <p className="text-sm text-muted-foreground">
          {view === "approved" ? (topiclessOnly ? "Konusuz soru yok." : "Onaylanmış soru yok.") : "Onay bekleyen soru yok."}
        </p>
      ) : null}

      <ul className="space-y-4">
        {(items ?? []).map((q) => (
          <li key={q.id} className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span className="rounded bg-muted px-2 py-0.5">{SOURCE_LABEL[q.source]}</span>
              <span className="rounded bg-muted px-2 py-0.5 font-medium text-foreground">{q.program === "lgs" ? "LGS" : "YKS"}</span>
              <span className="rounded bg-muted px-2 py-0.5">{q.subject}</span>
              {q.objectiveCode ? <span className="rounded bg-muted px-2 py-0.5">{q.objectiveCode}</span> : null}
              <span className="rounded bg-muted px-2 py-0.5">{q.model}</span>
              <span className="rounded bg-muted px-2 py-0.5">{q.runDate}</span>
              {q.difficulty ? (
                <span className="rounded bg-muted px-2 py-0.5 font-medium text-foreground">{DIFFICULTY_LABEL[q.difficulty]}</span>
              ) : null}
              <AiReviewBadge verdict={q.aiVerdict} confidence={q.aiConfidence} auto={q.autoReviewed} />
              {view === "approved" ? (
                <span className="rounded bg-muted px-2 py-0.5 font-medium">{q.inPanel ? "Öğrenciye açık" : "Aktarılamadı"}</span>
              ) : null}
              {view === "approved" && q.inPanel && q.program === "yks" ? <TopicBadge topic={q.panelTopic ?? null} /> : null}
            </div>
            <AiReviewNote verdict={q.aiVerdict} reason={q.aiReason} />
            {view === "pending" && editingId === q.id ? (
              <QuestionEditor<PoolQuestion>
                questionId={q.id}
                initial={{ stem: q.body.stem, options: q.body.options, key: q.body.key, explanation: q.body.explanation }}
                onCancel={() => setEditingId(null)}
                onSaved={(saved) => {
                  setItems((prev) => (prev ?? []).map((item) => (item.id === saved.id ? saved : item)));
                  setEditingId(null);
                }}
              />
            ) : (
              <QuestionContent q={q} />
            )}
            <Basis q={q} />
            {view === "approved" ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => void revoke(q.id)}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Onayı geri al
                </button>
                {q.inPanel && q.program === "yks" ? (
                  <TopicPicker
                    questionId={q.id}
                    current={q.panelTopic ?? null}
                    onSaved={(topic) => topicSaved(q.id, topic)}
                  />
                ) : null}
              </div>
            ) : editingId === q.id ? null : (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm">
                  Zorluk
                  <select
                    value={picked[q.id] ?? q.difficulty ?? ""}
                    onChange={(event) => setPicked((prev) => ({ ...prev, [q.id]: event.target.value as Difficulty }))}
                    className="rounded-md border bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="" disabled>
                      Belirsiz
                    </option>
                    {Object.entries(DIFFICULTY_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => void decide(q.id, "APPROVED")}
                  className="rounded-md bg-green-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
                >
                  Onayla
                </button>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => void decide(q.id, "REJECTED")}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Reddet
                </button>
                <button
                  type="button"
                  disabled={busyId === q.id}
                  onClick={() => setEditingId(q.id)}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Düzelt
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
        </>
      )}
    </div>
  );
}

function QuestionContent({ q }: { q: PoolQuestion }) {
  return (
    <>
      <p className="whitespace-pre-line text-sm">{q.body.stem}</p>
      <ol className="space-y-1 text-sm">
        {q.body.options.map((opt, i) => {
          const letter = QUESTION_LETTERS[i];
          const isKey = letter === q.body.key;
          return (
            <li key={letter} className={isKey ? "font-semibold text-green-700" : ""}>
              {letter}) {opt}
              {isKey ? " ✓" : ""}
              {q.body.meta?.option_origins?.[i] && !isKey ? (
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  (çeldirici: {q.body.meta.option_origins[i]})
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {q.body.explanation ? <p className="text-xs text-muted-foreground">Açıklama: {q.body.explanation}</p> : null}
    </>
  );
}

/** "Bu soru neye dayanıyor": dayandığı çıkmış soru, kazanım, soru biçimi ve üretim değerleri. Eski satırlarda meta yoktur. */
function Basis({ q }: { q: PoolQuestion }) {
  const meta = q.body.meta;
  const rows: [string, string][] = [];
  if (meta?.reference_question) rows.push(["Dayandığı çıkmış soru", meta.reference_question]);
  if (q.objectiveCode || meta?.objective_text) {
    rows.push(["Kazanım", [q.objectiveCode, meta?.objective_text].filter(Boolean).join(" — ")]);
  }
  if (meta?.course) rows.push(["Ders", meta.course]);
  if (meta?.form) rows.push(["Soru biçimi", FORM_LABEL[meta.form] ?? meta.form]);
  rows.push(["Üretici", q.source === "AIG" ? `Kod ile üretildi (model: ${q.model})` : `Dil modeli (${q.model})`]);
  const params = Object.entries(meta?.params ?? {});
  return (
    <div className="space-y-1 rounded-md bg-muted/50 p-3 text-xs">
      <p className="font-medium">Dayanak</p>
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {params.length ? (
        <details>
          <summary className="cursor-pointer text-muted-foreground">Üretimde kullanılan değerler</summary>
          <p className="mt-1">{params.map(([k, v]) => `${k} = ${String(v)}`).join(" · ")}</p>
        </details>
      ) : null}
    </div>
  );
}
