import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { Pool } from "pg";

function loadDotEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

async function seedDemo(): Promise<void> {
  loadDotEnv();
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is missing");

  const pool = new Pool({ connectionString: dbUrl });
  try {
    const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL || "admin@bdchildmap.org";
    const adminPass = process.env.BOOTSTRAP_ADMIN_PASSWORD || "ChangeMeAdmin!2026";
    const adminHash = await bcrypt.hash(adminPass, 12);

    const adminRes = await pool.query<{ id: string }>(
      `INSERT INTO users (full_name, email, password_hash, role, email_verified_at)
       VALUES ('Platform Administrator', $1, $2, 'ADMIN', NOW())
       ON CONFLICT (email) DO UPDATE SET
         role = 'ADMIN',
         email_verified_at = COALESCE(users.email_verified_at, NOW())
       RETURNING id`,
      [adminEmail.toLowerCase(), adminHash]
    );
    const adminId = adminRes.rows[0]!.id;

    const reporterHash = await bcrypt.hash("ReporterDemo!2026", 12);
    const reporterRes = await pool.query<{ id: string }>(
      `INSERT INTO users (full_name, email, phone, password_hash, role, email_verified_at)
       VALUES ('Karim Rahman', 'reporter@bdchildmap.org', '01711000111', $1, 'USER', NOW())
       ON CONFLICT (email) DO UPDATE SET
         email_verified_at = COALESCE(users.email_verified_at, NOW())
       RETURNING id`,
      [reporterHash]
    );
    const reporterId = reporterRes.rows[0]!.id;

    const sampleReports = [
      {
        caseCode: "BD-2026-100101",
        status: "APPROVED",
        isPublic: true,
        childName: "Arafat Hossain",
        age: 7,
        gender: "MALE",
        physical: "Medium build, short black hair, small mole near left eyebrow.",
        clothing: "Blue striped t-shirt, dark navy shorts, red rubber sandals.",
        lastSeenAt: new Date(Date.now() - 1000 * 60 * 60 * 18),
        landmark: "Near Farmgate Footover Bridge, Tejgaon",
        notes: "Last seen near the southern bus stop entrance around 4:30 PM.",
        lat: 23.7575,
        lng: 90.3892,
      },
      {
        caseCode: "BD-2026-100102",
        status: "APPROVED",
        isPublic: true,
        childName: "Nusrat Jahan",
        age: 9,
        gender: "FEMALE",
        physical: "Slim build, shoulder-length braided hair, speaks Sylheti and Bengali.",
        clothing: "Yellow cotton salwar kameez with green scarf.",
        lastSeenAt: new Date(Date.now() - 1000 * 60 * 60 * 36),
        landmark: "Amberkhana Point Market Area, Sylhet",
        notes: "Separated from family while shopping before evening rain.",
        lat: 24.9048,
        lng: 91.8687,
      },
      {
        caseCode: "BD-2026-100103",
        status: "APPROVED",
        isPublic: true,
        childName: "Rafiul Islam",
        age: 11,
        gender: "MALE",
        physical: "Tall for age, curly hair, carrying a small green school backpack.",
        clothing: "White school shirt and khaki trousers.",
        lastSeenAt: new Date(Date.now() - 1000 * 60 * 60 * 48),
        landmark: "Bahaddarhat Bus Terminal, Chattogram",
        notes: "Boarded wrong local bus after school hours.",
        lat: 22.3688,
        lng: 91.8439,
      },
      {
        caseCode: "BD-2026-100104",
        status: "FOUND",
        isPublic: true,
        childName: "Mim Akter",
        age: 6,
        gender: "FEMALE",
        physical: "Short hair with pink hairclip, fair complexion.",
        clothing: "Light pink frock.",
        lastSeenAt: new Date(Date.now() - 1000 * 60 * 60 * 96),
        landmark: "Saheb Bazar Zero Point, Rajshahi",
        notes: "Safely reunited with parents via community tip.",
        lat: 24.3636,
        lng: 88.6241,
      },
      {
        caseCode: "BD-2026-100105",
        status: "PENDING_REVIEW",
        isPublic: false,
        childName: "Siam Ahmed",
        age: 8,
        gender: "MALE",
        physical: "Short cropped hair, wearing eyeglasses.",
        clothing: "Grey polo shirt and black pants.",
        lastSeenAt: new Date(Date.now() - 1000 * 60 * 60 * 6),
        landmark: "Shib Bari More, Khulna",
        notes: "Awaiting moderator verification call with guardian.",
        lat: 22.8156,
        lng: 89.5532,
      },
    ];

    for (const r of sampleReports) {
      const geoRes = await pool.query<{
        div_id: number;
        dist_id: number;
        upa_id: number;
        union_id: number | null;
      }>(
        `SELECT
           (SELECT id FROM admin_divisions ORDER BY ST_Contains(geom, ST_SetSRID(ST_MakePoint($1, $2), 4326)) DESC, ST_Distance(centroid::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) ASC LIMIT 1) AS div_id,
           (SELECT id FROM admin_districts ORDER BY ST_Contains(geom, ST_SetSRID(ST_MakePoint($1, $2), 4326)) DESC, ST_Distance(centroid::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) ASC LIMIT 1) AS dist_id,
           (SELECT id FROM admin_upazilas ORDER BY ST_Contains(geom, ST_SetSRID(ST_MakePoint($1, $2), 4326)) DESC, ST_Distance(centroid::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) ASC LIMIT 1) AS upa_id,
           (SELECT id FROM admin_unions WHERE geom IS NOT NULL AND ST_Contains(geom, ST_SetSRID(ST_MakePoint($1, $2), 4326)) LIMIT 1) AS union_id`,
        [r.lng, r.lat]
      );
      const g = geoRes.rows[0];
      if (!g?.div_id || !g.dist_id || !g.upa_id) {
        console.warn(`Skipping ${r.caseCode} — geo hierarchy not resolved yet.`);
        continue;
      }

      const repRes = await pool.query<{ id: string }>(
        `INSERT INTO missing_reports (
           case_code, reporter_id, status, is_publicly_visible,
           child_name, approx_age, gender, physical_description, clothing_description,
           last_seen_at, last_seen_landmark, additional_notes,
           exact_point, public_point, division_id, district_id, upazila_id, union_id,
           reviewed_by, reviewed_at
         ) VALUES (
           $1, $2, $3::report_status, $4,
           $5, $6, $7::child_gender, $8, $9,
           $10, $11, $12,
           ST_SetSRID(ST_MakePoint($13, $14), 4326),
           ST_SetSRID(ST_MakePoint($13 + 0.0012, $14 + 0.0011), 4326),
           $15, $16, $17, $18,
           $19, CASE WHEN $4 THEN NOW() ELSE NULL END
         )
         ON CONFLICT (case_code) DO NOTHING
         RETURNING id`,
        [
          r.caseCode,
          reporterId,
          r.status,
          r.isPublic,
          r.childName,
          r.age,
          r.gender,
          r.physical,
          r.clothing,
          r.lastSeenAt,
          r.landmark,
          r.notes,
          r.lng,
          r.lat,
          g.div_id,
          g.dist_id,
          g.upa_id,
          g.union_id,
          r.isPublic ? adminId : null,
        ]
      );

      if (repRes.rows[0]) {
        await pool.query(
          `INSERT INTO missing_report_private (
             report_id, reporter_contact_name, reporter_phone_primary,
             reporter_email, exact_residential_address, relationship_to_child
           ) VALUES ($1, 'Karim Rahman', '01711000111', 'reporter@bdchildmap.org', 'Confidential Private Residential Address', 'Parent / Guardian')
           ON CONFLICT (report_id) DO NOTHING`,
          [repRes.rows[0].id]
        );
      }
    }

    console.log("Demo accounts and sample missing-child reports seeded.");
    console.log(`Admin login: ${adminEmail} / ${adminPass}`);
    console.log("Reporter login: reporter@bdchildmap.org / ReporterDemo!2026");
  } finally {
    await pool.end();
  }
}

seedDemo().catch((err) => {
  console.error("Seed demo failed:", err);
  process.exit(1);
});
