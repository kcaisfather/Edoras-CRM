import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { dbError } from "@/lib/api/server";
import { leadCreateSchema, toContactColumns } from "@/lib/domain/crm/schemas";
import { clientIp, createRateLimiter } from "@/lib/server/rate-limit";
import { normalizeTrPhone } from "@/lib/utils/phone";

export const dynamic = "force-dynamic";

const limiter = createRateLimiter({ limit: 12, windowMs: 10 * 60 * 1000 });
const bodySchema = z.object({
  submissionId: z.uuid(),
  form: z.enum(["demo", "teklif"]),
  organizationName: z.string().trim().max(200),
  contactName: z.string().trim().max(200),
  contactEmail: z.string().trim().max(254),
  contactPhone: z.string().trim().max(40).default(""),
  institutionType: z.string().trim().max(40).default(""),
  studentCount: z.string().trim().max(40).default(""),
  packageName: z.string().trim().max(40).default(""),
  message: z.string().trim().max(3000).default(""),
  source: z.string().trim().max(100).default(""),
});

function authorized(request: Request): boolean {
  const expected = process.env.WEBSITE_LEAD_INGEST_SECRET;
  const supplied = request.headers.get("x-website-lead-secret") ?? "";
  if (!expected || !supplied) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  if (!authorized(request)) {
    return NextResponse.json({ success: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const ip = clientIp(request.headers);
  const limited = limiter.hit(ip);
  if (!limited.ok) {
    return NextResponse.json({ success: false }, {
      status: 429,
      headers: { "Retry-After": String(limited.retryAfterSec), "Cache-Control": "no-store" },
    });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ success: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ success: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const values = parsed.data;
  const [firstName = "", ...lastParts] = values.contactName.split(/\s+/).filter(Boolean);
  const lastName = lastParts.join(" ");
  // Site telefonu serbest metin alır ("444 1 234", "0212 … dahili 4"): tanınmayan numara talebi düşürmez, nota yazılır.
  const phoneUnreadable = values.contactPhone !== "" && normalizeTrPhone(values.contactPhone) === null;
  const candidate = leadCreateSchema.safeParse({
    organizationName: values.organizationName,
    contactFirstName: firstName,
    contactLastName: lastName,
    contactEmail: values.contactEmail,
    contactPhone: phoneUnreadable ? "" : values.contactPhone,
    status: "ARANACAK",
    source: "EDORAS",
  });
  if (!candidate.success) {
    return NextResponse.json({ success: false }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  const db = getSupabaseAdminClient();
  const existing = await db.from("crm_leads").select("id")
    .eq("external_submission_id", values.submissionId).maybeSingle();
  if (existing.error) throw dbError(existing.error);
  if (existing.data) {
    return NextResponse.json({ success: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }

  const { data, error } = await db.from("crm_leads").insert({
    ...toContactColumns(candidate.data),
    status: "ARANACAK",
    source: "EDORAS",
    external_submission_id: values.submissionId,
    created_by: null,
    updated_by: null,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ success: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
    }
    throw dbError(error);
  }

  const detail = [
    values.form === "demo" ? "Web sitesi demo talebi" : "Web sitesi fiyat teklifi talebi",
    phoneUnreadable && "Telefon (formda yazıldığı gibi): " + values.contactPhone,
    values.institutionType && "Kurum türü: " + values.institutionType,
    values.studentCount && "Öğrenci sayısı: " + values.studentCount,
    values.packageName && "Paket: " + values.packageName,
    values.source && "Kampanya kaynağı: " + values.source,
    values.message && "Mesaj: " + values.message,
  ].filter(Boolean).join("\n");
  const note = await db.from("crm_notes").insert({
    lead_id: data.id,
    author_id: null,
    author_name: "Web sitesi",
    content: detail,
  });
  if (note.error) throw dbError(note.error);

  return NextResponse.json({ success: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
