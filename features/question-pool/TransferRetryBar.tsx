"use client";

import { useState } from "react";

type TransferRetryPart = { transferred: number; autoApproved: number; unmatched: number; failed: number; next: string | null };

/** Sunucu çağrı başına 40 soru işler; 60 tur 2.400 soruya yeter, sonsuz döngüye karşı üst sınır. */
const MAX_ROUNDS = 60;

function retryNotice(total: Omit<TransferRetryPart, "next">): string {
  const parts = [`${total.autoApproved} soru onaylanıp Mini Test'e aktarıldı`, `${total.transferred} onaylı soru aktarıldı`];
  if (total.unmatched > 0) parts.push(`${total.unmatched} sorunun karşılığı panelde bulunamadı`);
  if (total.failed > 0) parts.push(`${total.failed} soruda hata oluştu`);
  return `${parts.join(", ")}.`;
}

/**
 * Panele ulaşamamış soruları yeniden dener (24.12): konusu / kazanımı CRM'de sonradan tanımlanan kodların soruları
 * kendiliğinden aktarılmaz. Sunucu parça parça işler; `next` boşalana dek aynı uç çağrılır.
 */
export function TransferRetryBar({
  onStart,
  onDone,
}: {
  onStart: () => void;
  onDone: (message: string, interrupted: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    onStart();
    const total = { transferred: 0, autoApproved: 0, unmatched: 0, failed: 0 };
    let after: string | null = null;
    let interrupted = false;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await fetch("/api/question-pool/retry-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ after }),
      });
      if (!res.ok) {
        interrupted = true;
        break;
      }
      const part = (await res.json()) as TransferRetryPart;
      total.transferred += part.transferred;
      total.autoApproved += part.autoApproved;
      total.unmatched += part.unmatched;
      total.failed += part.failed;
      after = part.next;
      if (!after) break;
    }
    setBusy(false);
    onDone(retryNotice(total), interrupted);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
      <p className="text-muted-foreground">
        Konusu sonradan tanımlanan sorular kendiliğinden aktarılmaz. Yeniden denemede onaylı olanlar aktarılır, ön
        incelemesi onay olan kalıp soruları onaylanır.
      </p>
      <button type="button" disabled={busy} onClick={() => void run()} className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50">
        {busy ? "Deneniyor…" : "Aktarılamayanları yeniden dene"}
      </button>
    </div>
  );
}
