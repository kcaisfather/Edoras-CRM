import "server-only";

import type { StaffContext } from "@/lib/api/server";
import { HttpError } from "@/lib/api/server";
import {
  isRecordsModeBlockedByMobile,
  type PrivateLessonCounting,
  type PrivateLessonCountingInput,
} from "@/lib/domain/institutions/private-lesson-counting";
import { recordAudit } from "./audit";
import {
  getEdorasInstitution,
  getEdorasMobileLatestBuilds,
  getEdorasPrivateLessonCounting,
  setEdorasPrivateLessonCounting,
} from "./edoras";

/**
 * Kurum ayrıntısı → "Birebir sayım modu" (GET/PATCH /api/institutions/{id}/private-lesson-counting). Edoras erişimi
 * edoras.ts'te; burası yalnız iz alanını kurar ve işlem kaydını yazar. Panel modülleri gibi kurumun CRM kaydı ŞART
 * DEĞİL — Edoras'ta var olması yeter.
 */
export function getPrivateLessonCounting(institutionId: string): Promise<PrivateLessonCounting> {
  return getEdorasPrivateLessonCounting(institutionId);
}

export async function setPrivateLessonCounting(
  institutionId: string,
  input: PrivateLessonCountingInput,
  staff: StaffContext
): Promise<PrivateLessonCounting> {
  // Edoras tarafındaki iz: kimin değiştirdiği Edoras tarafında da görünsün (e-posta değil ad; yoksa kullanıcı kimliği).
  const updatedBy = `crm:${staff.fullName?.trim() || staff.userId}`;
  const current = await getEdorasPrivateLessonCounting(institutionId);
  if (input.expectedMode && current.mode !== input.expectedMode) {
    throw new HttpError(409, "EDORAS_SETTING_CHANGED", undefined, "private_lesson_counting");
  }
  if (input.mode === "records" && current.mode !== "records" && isRecordsModeBlockedByMobile(await getEdorasMobileLatestBuilds())) {
    throw new HttpError(409, "EDORAS_MOBILE_TOO_OLD", undefined, "private_lesson_counting");
  }
  const { previous, state } = await setEdorasPrivateLessonCounting(institutionId, input.mode, updatedBy);
  // Mod zaten istenen moddaysa da satır yazıldı (iz tazelendi) ama değişiklik yok → işlem kaydı düşmez.
  if (previous.mode !== state.mode) {
    const institution = await getEdorasInstitution(institutionId);
    await recordAudit(staff, {
      action: "PRIVATE_LESSON_COUNTING_CHANGED",
      entityType: "institution",
      entityId: institutionId,
      entityLabel: institution?.name ?? null,
      details: { from: previous.mode, to: state.mode },
    });
  }
  return state;
}
