import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AuthError,
  requireAuthenticatedUser,
  requireVerifiedReporter,
} from "@/server/auth/session";
import { processAndStoreChildPhoto } from "@/server/media/storage";
import {
  createMissingChildReport,
  listReportsForOwner,
  type ChildGender,
} from "@/server/reports/service";
import { verifyHumanChallenge } from "@/server/security/captcha";
import { checkRateLimit, getClientIp } from "@/server/security/rate-limit";

const createReportSchema = z.object({
  childName: z.string().trim().max(120).optional().nullable(),
  approxAge: z.coerce.number().int().min(0).max(17).optional().nullable(),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "UNKNOWN"]).default("UNKNOWN"),
  physicalDescription: z.string().trim().min(5, "Physical description is required").max(1500),
  clothingDescription: z.string().trim().min(3, "Clothing description is required").max(1000),
  lastSeenAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Valid date/time is required"),
  lastSeenLandmark: z.string().trim().min(3, "Last known location/landmark is required").max(500),
  additionalNotes: z.string().trim().max(2000).optional().nullable(),
  lat: z.coerce.number().min(20.34).max(26.64),
  lng: z.coerce.number().min(88.01).max(92.68),
  divisionId: z.coerce.number().int().positive().optional(),
  districtId: z.coerce.number().int().positive().optional(),
  upazilaId: z.coerce.number().int().positive().optional(),
  unionId: z.coerce.number().int().positive().optional().nullable(),
  villageName: z.string().trim().max(160).optional().nullable(),
  reporterContactName: z.string().trim().min(2, "Contact person name is required").max(120),
  reporterPhonePrimary: z
    .string()
    .trim()
    .min(6, "Contact phone number is required")
    .max(30),
  reporterPhoneSecondary: z.string().trim().max(30).optional().nullable(),
  reporterEmail: z.string().trim().email().optional().or(z.literal("")).nullable(),
  exactResidentialAddress: z.string().trim().max(400).optional().nullable(),
  relationshipToChild: z.string().trim().min(2, "Relationship to child is required").max(80),
  captchaToken: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireAuthenticatedUser();
    const items = await listReportsForOwner(user.id);
    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("List own reports error:", error);
    return NextResponse.json(
      { error: "Failed to load your reports." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const ip = getClientIp(request);

  try {
    const user = await requireVerifiedReporter();
    const rl = checkRateLimit(`report-create:${user.id}:${ip}`, 5, 3_600_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Report submission rate limit reached. Please wait before submitting another report." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    let rawFields: Record<string, unknown> = {};
    let photoFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      for (const [k, v] of form.entries()) {
        if (k === "photo" && v instanceof File && v.size > 0) {
          photoFile = v;
        } else if (typeof v === "string") {
          rawFields[k] = v === "" ? undefined : v;
        }
      }
    } else {
      rawFields = (await request.json()) as Record<string, unknown>;
    }

    const parsed = createReportSchema.safeParse(rawFields);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid report submission." },
        { status: 400 }
      );
    }

    const human = await verifyHumanChallenge(parsed.data.captchaToken, ip);
    if (!human.ok) {
      return NextResponse.json({ error: human.error }, { status: 400 });
    }

    let media: Awaited<ReturnType<typeof processAndStoreChildPhoto>> | null = null;
    if (photoFile) {
      const buf = Buffer.from(await photoFile.arrayBuffer());
      media = await processAndStoreChildPhoto(buf);
    }

    const created = await createMissingChildReport({
      reporterId: user.id,
      childName: parsed.data.childName,
      approxAge: parsed.data.approxAge ?? null,
      gender: parsed.data.gender as ChildGender,
      physicalDescription: parsed.data.physicalDescription,
      clothingDescription: parsed.data.clothingDescription,
      lastSeenAt: parsed.data.lastSeenAt,
      lastSeenLandmark: parsed.data.lastSeenLandmark,
      additionalNotes: parsed.data.additionalNotes,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
      divisionId: parsed.data.divisionId,
      districtId: parsed.data.districtId,
      upazilaId: parsed.data.upazilaId,
      unionId: parsed.data.unionId ?? null,
      villageName: parsed.data.villageName,
      reporterContactName: parsed.data.reporterContactName,
      reporterPhonePrimary: parsed.data.reporterPhonePrimary,
      reporterPhoneSecondary: parsed.data.reporterPhoneSecondary,
      reporterEmail: parsed.data.reporterEmail || null,
      exactResidentialAddress: parsed.data.exactResidentialAddress,
      relationshipToChild: parsed.data.relationshipToChild,
      media,
      ip,
    });

    return NextResponse.json(
      {
        report: created,
        message:
          "Report submitted for verification. It will appear publicly once reviewed by a moderator.",
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message =
      error instanceof Error ? error.message : "Failed to submit missing child report.";
    console.error("Create report error:", error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
