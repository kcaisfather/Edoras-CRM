import "server-only";

import type { StaffContext } from "@/lib/api/server";
import type { PanelModuleState, PanelModuleToggleInput } from "@/lib/domain/institutions/panel-modules";
import type { SchoolAiCoachSeatLimitInput, SchoolAiCoachSeats } from "@/lib/domain/individual/school-ai-coach";
import { recordAudit } from "./audit";
import {
  getEdorasInstitution,
  getEdorasPanelModules,
  getEdorasSchoolAiCoachSeats,
  setEdorasPanelModule,
  setEdorasSchoolAiCoachSeatLimit,
} from "./edoras";

/**
 * Kurum ayrıntısı → "Panel modülleri" (GET/PATCH /api/institutions/{id}/modules). Edoras erişimi edoras.ts'te;
 * burası yalnız iz alanını kurar ve işlem kaydını yazar. Kurumun CRM kaydı ŞART DEĞİL (CRM öncesi açılmış kurumda
 * da modül açılabilir) — Edoras'ta var olması yeter.
 */
export function listPanelModules(institutionId: string): Promise<PanelModuleState[]> {
  return getEdorasPanelModules(institutionId);
}

export async function setPanelModule(
  institutionId: string,
  input: PanelModuleToggleInput,
  staff: StaffContext
): Promise<PanelModuleState[]> {
  // Edoras tarafındaki iz: kimin açtığı Edoras panelinden de görünsün (e-posta değil ad; yoksa kullanıcı kimliği).
  const updatedBy = `crm:${staff.fullName?.trim() || staff.userId}`;
  const modules = await setEdorasPanelModule(institutionId, input.key, input.enabled, updatedBy);
  const institution = await getEdorasInstitution(institutionId);
  await recordAudit(staff, {
    action: "PANEL_MODULE_CHANGED",
    entityType: "institution",
    entityId: institutionId,
    entityLabel: institution?.name ?? null,
    details: { module: input.key, enabled: input.enabled },
  });
  return modules;
}

/** "Kurum öder" AI Koç koltukları (GET/PUT /api/institutions/{id}/ai-coach-seats; Edoras 465). */
export function getSchoolAiCoachSeats(institutionId: string): Promise<SchoolAiCoachSeats | null> {
  return getEdorasSchoolAiCoachSeats(institutionId);
}

export async function setSchoolAiCoachSeatLimit(
  institutionId: string,
  input: SchoolAiCoachSeatLimitInput,
  staff: StaffContext
): Promise<SchoolAiCoachSeats | null> {
  const updatedBy = `crm:${staff.fullName?.trim() || staff.userId}`;
  const before = await getEdorasSchoolAiCoachSeats(institutionId);
  const seats = await setEdorasSchoolAiCoachSeatLimit(institutionId, input.limit, updatedBy);
  const institution = await getEdorasInstitution(institutionId);
  await recordAudit(staff, {
    action: "SCHOOL_AI_COACH_SEATS_CHANGED",
    entityType: "institution",
    entityId: institutionId,
    entityLabel: institution?.name ?? null,
    details: { before: before?.limit ?? null, after: input.limit },
  });
  return seats;
}
