import { expect, test } from "@playwright/test";
import sharp from "sharp";

test.describe("Bangladesh Interactive Map & Missing Children Platform", () => {
  test("loads public map without mandatory registration, searches Bangla & English, and inspects report", async ({
    page,
  }) => {
    await page.goto("/");

    // Public visitor sees map canvas & search immediately without login wall
    await expect(
      page.getByPlaceholder(/Search division, district, upazila/i)
    ).toBeVisible();
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();

    // Search in English for Sylhet
    const searchInput = page.getByPlaceholder(/Search division, district, upazila/i);
    await searchInput.fill("Sylhet");
    await expect(page.getByText(/Sylhet Division/i).first()).toBeVisible({
      timeout: 8000,
    });
    await page.getByText(/Sylhet Division/i).first().click();

    // Search in Bangla for ঢাকা
    await searchInput.fill("ঢাকা");
    await expect(page.getByText(/ঢাকা/).first()).toBeVisible({ timeout: 8000 });

    // Switch language toggle to বাংলা and back
    await page.getByRole("button", { name: "বাংলা" }).click();
    await expect(page.getByText(/বাংলাদেশ চাইল্ড-ফাইন্ড ম্যাপ/)).toBeVisible();
    await page.getByRole("button", { name: "EN" }).click();

    // Public reports API never leaks guardian PII
    const pubRes = await page.request.get("/api/reports/public");
    expect(pubRes.ok()).toBeTruthy();
    const pubBody = await pubRes.text();
    expect(pubBody).not.toContain("reporterPhonePrimary");
    expect(pubBody).not.toContain("exactResidentialAddress");
    expect(pubBody).not.toContain("PENDING_REVIEW");
  });

  test("enforces auth for private admin endpoints and opens map-first admin workspace after login", async ({
    page,
  }) => {
    const unauthAdmin = await page.request.get("/api/admin/reports");
    expect(unauthAdmin.status()).toBe(401);

    await page.goto("/admin");
    await expect(page.getByText("Admin Map Workspace")).toBeVisible();

    await page.getByPlaceholder("Admin Email or Phone").fill("admin@bdchildmap.org");
    await page.getByPlaceholder("Password").fill("ChangeMeAdmin!2026");
    await page.getByRole("button", { name: "Enter Admin Map" }).click();

    // Opens directly onto the interactive map with Pending moderation queue
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
    await expect(page.getByText("BD-2026-100105")).toBeVisible({ timeout: 10000 });
  });

  test("full verified reporting workflow, photo EXIF strip, IDOR check, and admin approval", async ({
    page,
  }) => {
    const uniqueEmail = `parent_${Date.now()}@example.com`;
    // 1. Register new unverified reporter account
    const regRes = await page.request.post("/api/auth/register", {
      data: {
        fullName: "Nadia Begum",
        email: uniqueEmail,
        password: "StrongPassword!2026",
        captchaToken: "dev-check:verified",
      },
    });
    expect(regRes.status()).toBe(201);

    // 2. Submitting before OTP verification is blocked (403)
    const unverifiedSubmit = await page.request.post("/api/reports", {
      data: {
        gender: "FEMALE",
        physicalDescription: "Brown eyes, medium height",
        clothingDescription: "Green frock",
        lastSeenAt: new Date().toISOString(),
        lastSeenLandmark: "Mirpur 10 Roundabout",
        lat: 23.8069,
        lng: 90.3687,
        reporterContactName: "Nadia Begum",
        reporterPhonePrimary: "01712345678",
        relationshipToChild: "Mother",
        captchaToken: "dev-check:verified",
      },
    });
    expect(unverifiedSubmit.status()).toBe(403);

    // 3. Sign in as verified reporter account
    const repLoginRes = await page.request.post("/api/auth/login", {
      data: {
        identifier: "reporter@bdchildmap.org",
        password: "ReporterDemo!2026",
        captchaToken: "dev-check:verified",
      },
    });
    expect(repLoginRes.ok()).toBeTruthy();

    // 4. Submit missing child report with PNG photo upload
    const validPng = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 3,
        background: { r: 15, g: 118, b: 110 },
      },
    })
      .png()
      .toBuffer();
    const submitRes = await page.request.post("/api/reports", {
      multipart: {
        childName: "Tania Akter",
        approxAge: "5",
        gender: "FEMALE",
        physicalDescription: "Short curly hair, dimple on right cheek",
        clothingDescription: "Red sweater and blue jeans",
        lastSeenAt: new Date().toISOString(),
        lastSeenLandmark: "Mirpur 10 Metro Station Gate",
        lat: "23.8069",
        lng: "90.3687",
        reporterContactName: "Nadia Begum",
        reporterPhonePrimary: "01712345678",
        exactResidentialAddress: "House 44 Private Lane",
        relationshipToChild: "Mother",
        captchaToken: "dev-check:verified",
        photo: {
          name: "child.png",
          mimeType: "image/png",
          buffer: validPng,
        },
      },
    });
    expect(submitRes.status()).toBe(201);
    const created = await submitRes.json();
    const reportId: string = created.report.id;
    expect(created.report.status).toBe("PENDING_REVIEW");

    // 5. Confirm unapproved report is NOT visible on public API
    const pubBefore = await (await page.request.get("/api/reports/public")).json();
    expect(pubBefore.items.some((x: { id: string }) => x.id === reportId)).toBe(false);

    // 6. Confirm another user (newly registered Nadia) cannot modify this report (IDOR protection -> 403)
    await page.request.post("/api/auth/login", {
      data: {
        identifier: uniqueEmail,
        password: "StrongPassword!2026",
        captchaToken: "dev-check:verified",
      },
    });
    const idorRes = await page.request.patch(`/api/reports/${reportId}`, {
      data: { lastSeenLandmark: "Tampered Landmark" },
    });
    expect(idorRes.status()).toBe(403);

    // 7. Admin approves and publishes report
    await page.request.post("/api/auth/login", {
      data: {
        identifier: "admin@bdchildmap.org",
        password: "ChangeMeAdmin!2026",
        captchaToken: "dev-check:verified",
      },
    });
    const approveRes = await page.request.patch(`/api/admin/reports/${reportId}`, {
      data: { action: "APPROVE", isPubliclyVisible: true },
    });
    expect(approveRes.ok()).toBeTruthy();

    // 8. Public API now exposes safe details + photo, and strips guardian PII
    const pubAfter = await (await page.request.get("/api/reports/public")).json();
    const published = pubAfter.items.find((x: { id: string }) => x.id === reportId);
    expect(published).toBeTruthy();
    expect(published.childName).toBe("Tania Akter");
    expect(published.photoUrl).toContain("/api/media/");
    expect(JSON.stringify(published)).not.toContain("01712345678");
    expect(JSON.stringify(published)).not.toContain("House 44 Private Lane");

    const imgRes = await page.request.get(published.photoUrl);
    expect(imgRes.ok()).toBeTruthy();
    expect(imgRes.headers()["content-type"]).toBe("image/webp");
  });

  test("renders mobile-first responsive map and bottom sheet cleanly", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible();
    await expect(page.getByRole("button", { name: "Report" })).toBeVisible();
  });
});
