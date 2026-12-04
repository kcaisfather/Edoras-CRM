/**
 * Onaylı sorunun KONUSU (panel migration 478, `mini_test_questions.topic_id`) — elle seçim (04.12).
 *
 * Panel konuyu kazanımın konu bağından kendisi seçer; kazanım birden çok farklı adlı konuya bağlıysa (edebiyatta "A.2.15"
 * gibi 8 dönem) konu boş kalır ve soru AI Koç'a yazılmaz, konu testinde çıkmaz. Yönetici CRM onay ekranında konuyu seçer;
 * seçim panelde saklanır (CRM'de kopyası yok). Yeniden onay alanı göndermez → konu korunur; kazanım değişirse panel
 * tetikleyicisi yeniden hesaplar. Panelde `refresh_mini_test_topics(true)` elle seçimi EZER (yalnız boşları dolduran
 * varsayılan çağrı ezmez).
 *
 * Sıra: kazanımın bağlı konuları önce (onaylı → gözlenen → önerilen), sonra kataloğun geri kalanı (TYT, AYT; ders, ad).
 */

export type TopicExam = "TYT" | "AYT";

export type CatalogTopic = { id: number; name: string; subject: string; exam: TopicExam; subjectOrder: number | null };

export type TopicLink = { topicId: number; status: string };

export type TopicOption = { id: number; label: string };

export type TopicChoices = { suggested: TopicOption[]; others: TopicOption[] };

const LINK_RANK: Record<string, number> = { approved: 0, observed: 1, proposed: 2 };

/** "AYT Türk Dili ve Edebiyatı · Divan Edebiyatı" — ders adında sınav yoksa önüne eklenir. */
export function topicLabel(topic: Pick<CatalogTopic, "name" | "subject" | "exam">): string {
  const subject = new RegExp(`^${topic.exam}\\b`, "i").test(topic.subject) ? topic.subject : `${topic.exam} ${topic.subject}`;
  return `${subject} · ${topic.name}`;
}

function catalogOrder(a: CatalogTopic, b: CatalogTopic): number {
  return (
    (a.exam === b.exam ? 0 : a.exam === "TYT" ? -1 : 1) ||
    (a.subjectOrder ?? Number.MAX_SAFE_INTEGER) - (b.subjectOrder ?? Number.MAX_SAFE_INTEGER) ||
    a.subject.localeCompare(b.subject, "tr") ||
    a.id - b.id
  );
}

/**
 * Seçenekler: `suggested` = kazanımın reddedilmemiş bağları (katalogda olmayan konu düşer); `others` = kataloğun
 * geri kalanı. Bir konu iki listede birden görünmez.
 */
export function buildTopicChoices(catalog: readonly CatalogTopic[], links: readonly TopicLink[]): TopicChoices {
  const byId = new Map(catalog.map((topic) => [topic.id, topic]));
  const rank = new Map<number, number>();
  for (const link of links) {
    const r = LINK_RANK[link.status];
    if (r === undefined || !byId.has(link.topicId)) continue;
    rank.set(link.topicId, Math.min(rank.get(link.topicId) ?? r, r));
  }
  const suggested = [...rank]
    .sort(([a, ra], [b, rb]) => ra - rb || catalogOrder(byId.get(a)!, byId.get(b)!))
    .map(([id]) => ({ id, label: topicLabel(byId.get(id)!) }));
  const others = catalog
    .filter((topic) => !rank.has(topic.id))
    .sort(catalogOrder)
    .map((topic) => ({ id: topic.id, label: topicLabel(topic) }));
  return { suggested, others };
}
