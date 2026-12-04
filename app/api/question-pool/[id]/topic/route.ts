import { ok, parseBody, requireStaff, requireUuid, route } from "@/lib/api/server";
import { questionTopicSchema } from "@/lib/domain/question-pool/schemas";
import { getQuestionTopicChoices, setQuestionTopic } from "@/lib/server/question-pool";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Onaylı YKS sorusunun konu seçenekleri: kazanımın bağlı konuları önce, sonra TYT/AYT kataloğu. Yalnız ADMIN. */
export const GET = route(async (_request: Request, { params }: Ctx) => {
  await requireStaff({ role: "ADMIN" });
  return ok(await getQuestionTopicChoices(requireUuid((await params).id)));
});

/** Konuyu panelde yazar (`mini_test_questions.topic_id`): AI Koç ve konu testi bu konuyu kullanır. Yalnız ADMIN. */
export const PUT = route(async (request: Request, { params }: Ctx) => {
  const staff = await requireStaff({ role: "ADMIN" });
  const id = requireUuid((await params).id);
  const { topicId } = await parseBody(request, questionTopicSchema);
  return ok(await setQuestionTopic(id, topicId, staff));
});
