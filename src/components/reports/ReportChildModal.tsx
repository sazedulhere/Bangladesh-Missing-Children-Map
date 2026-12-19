"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  AuthUser,
  Locale,
  ResolvedMapLocation,
} from "@/types/platform";

interface ReportChildModalProps {
  locale: Locale;
  user: AuthUser | null;
  selectedLocation: ResolvedMapLocation | null;
  selectedPoint: { lat: number; lng: number } | null;
  onAuthChange: (user: AuthUser | null) => void;
  onClose: () => void;
  onSubmitted: (result: { caseCode: string }) => void;
}

export function ReportChildModal({
  locale,
  user,
  selectedLocation,
  selectedPoint,
  onAuthChange,
  onClose,
  onSubmitted,
}: ReportChildModalProps) {
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [otpChannel, setOtpChannel] = useState<"EMAIL" | "PHONE">("EMAIL");
  const [otpCode, setOtpCode] = useState("");
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [needsOtp, setNeedsOtp] = useState(Boolean(user && !user.isVerified));
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Report fields
  const [childName, setChildName] = useState("");
  const [approxAge, setApproxAge] = useState("");
  const [gender, setGender] = useState<"MALE" | "FEMALE" | "OTHER" | "UNKNOWN">("UNKNOWN");
  const [physicalDescription, setPhysicalDescription] = useState("");
  const [clothingDescription, setClothingDescription] = useState("");
  const [lastSeenAt, setLastSeenAt] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [lastSeenLandmark, setLastSeenLandmark] = useState(
    selectedLocation?.nearestPlace?.nameEn ?? ""
  );
  const [villageName, setVillageName] = useState(
    selectedLocation?.nearestPlace?.nameEn ?? ""
  );
  const [additionalNotes, setAdditionalNotes] = useState("");
  const [reporterContactName, setReporterContactName] = useState(user?.fullName ?? "");
  const [reporterPhonePrimary, setReporterPhonePrimary] = useState(user?.phone ?? "");
  const [reporterPhoneSecondary, setReporterPhoneSecondary] = useState("");
  const [reporterEmail, setReporterEmail] = useState(user?.email ?? "");
  const [exactResidentialAddress, setExactResidentialAddress] = useState("");
  const [relationshipToChild, setRelationshipToChild] = useState("Parent / Guardian");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [humanConfirmed, setHumanConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeLat = selectedLocation?.lat ?? selectedPoint?.lat ?? 23.8103;
  const activeLng = selectedLocation?.lng ?? selectedPoint?.lng ?? 90.4125;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          captchaToken: "dev-check:verified",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Login failed.");
        return;
      }
      onAuthChange(data.user);
      setReporterContactName(data.user.fullName ?? "");
      setReporterEmail(data.user.email ?? "");
      setReporterPhonePrimary(data.user.phone ?? "");
      setNeedsOtp(!data.user.isVerified);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          phone,
          password,
          captchaToken: "dev-check:verified",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Registration failed.");
        return;
      }
      onAuthChange(data.user);
      setOtpChannel(data.verificationRequired.channel);
      setDevOtpPreview(data.verificationRequired.devCodePreview ?? null);
      setReporterContactName(data.user.fullName ?? "");
      setReporterEmail(data.user.email ?? "");
      setReporterPhonePrimary(data.user.phone ?? "");
      setNeedsOtp(true);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: otpChannel, code: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Verification failed.");
        return;
      }
      if (user) {
        onAuthChange({ ...user, isVerified: true });
      }
      setNeedsOtp(false);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!humanConfirmed) {
      setSubmitError("Please confirm the anti-spam verification checkbox.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const form = new FormData();
      if (childName.trim()) form.set("childName", childName.trim());
      if (approxAge.trim()) form.set("approxAge", approxAge.trim());
      form.set("gender", gender);
      form.set("physicalDescription", physicalDescription);
      form.set("clothingDescription", clothingDescription);
      form.set("lastSeenAt", new Date(lastSeenAt).toISOString());
      form.set("lastSeenLandmark", lastSeenLandmark);
      if (villageName.trim()) form.set("villageName", villageName.trim());
      if (additionalNotes.trim()) form.set("additionalNotes", additionalNotes.trim());
      form.set("lat", String(activeLat));
      form.set("lng", String(activeLng));
      if (selectedLocation?.division?.id) {
        form.set("divisionId", String(selectedLocation.division.id));
      }
      if (selectedLocation?.district?.id) {
        form.set("districtId", String(selectedLocation.district.id));
      }
      if (selectedLocation?.upazila?.id) {
        form.set("upazilaId", String(selectedLocation.upazila.id));
      }
      if (selectedLocation?.union?.id) {
        form.set("unionId", String(selectedLocation.union.id));
      }
      form.set("reporterContactName", reporterContactName);
      form.set("reporterPhonePrimary", reporterPhonePrimary);
      if (reporterPhoneSecondary.trim()) {
        form.set("reporterPhoneSecondary", reporterPhoneSecondary.trim());
      }
      if (reporterEmail.trim()) form.set("reporterEmail", reporterEmail.trim());
      if (exactResidentialAddress.trim()) {
        form.set("exactResidentialAddress", exactResidentialAddress.trim());
      }
      form.set("relationshipToChild", relationshipToChild);
      form.set("captchaToken", "dev-check:verified");
      if (photoFile) {
        form.set("photo", photoFile);
      }

      const res = await fetch("/api/reports", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Failed to submit report.");
        return;
      }

      onSubmitted({ caseCode: data.report.caseCode });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {locale === "bn"
                ? "নিখোঁজ শিশুর রিপোর্ট জমা দিন"
                : "Report a Missing Child"}
            </h2>
            <p className="text-xs text-slate-500">
              {selectedLocation
                ? locale === "bn"
                  ? selectedLocation.formattedBn
                  : selectedLocation.formattedEn
                : `${activeLat.toFixed(5)}, ${activeLng.toFixed(5)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 thin-scroll">
          {/* Selected Map Pin Banner */}
          <div className="mb-4 flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900">
            <MapPin className="h-4 w-4 shrink-0 text-teal-700" />
            <div className="min-w-0 flex-1">
              <span className="font-semibold">Associated Map Coordinates: </span>
              <span className="font-mono-code">
                {activeLat.toFixed(5)}, {activeLng.toFixed(5)}
              </span>
              {selectedLocation?.division && (
                <div className="mt-0.5 text-[11px] text-teal-800">
                  {[
                    selectedLocation.division.nameEn,
                    selectedLocation.district?.nameEn,
                    selectedLocation.upazila?.nameEn,
                    selectedLocation.union?.nameEn,
                  ]
                    .filter(Boolean)
                    .join(" → ")}
                </div>
              )}
            </div>
          </div>

          {/* Step A: Account & Verification Gate (Required only for reporting) */}
          {(!user || needsOtp) && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {needsOtp
                      ? "Verify your Email or Phone to Submit"
                      : "Verified Account Required to Submit a Report"}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Browsing the map is completely open. To prevent false alerts and protect children, please sign in or create a verified account before submitting. Your selected map location is preserved.
                  </p>
                </div>
              </div>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {authError}
                </div>
              )}

              {needsOtp && user ? (
                <form onSubmit={handleVerifyOtp} className="space-y-3">
                  {devOtpPreview && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      Development OTP Preview: <strong className="font-mono-code">{devOtpPreview}</strong>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Enter 6-digit verification code"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                    />
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      {authBusy ? "Verifying..." : "Verify Code"}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex gap-2 border-b border-slate-200 pb-2">
                    <button
                      type="button"
                      onClick={() => setAuthMode("login")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        authMode === "login"
                          ? "bg-teal-700 text-white"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode("register")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        authMode === "register"
                          ? "bg-teal-700 text-white"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      Create Account
                    </button>
                  </div>

                  {authMode === "login" ? (
                    <form onSubmit={handleLogin} className="space-y-3">
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Email or Bangladesh phone (01XXXXXXXXX)"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full rounded-lg bg-teal-700 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {authBusy ? "Signing in..." : "Sign In & Continue to Report"}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleRegister} className="space-y-3">
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your Full Name"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Email address"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                        />
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Phone (01XXXXXXXXX)"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                        />
                      </div>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password (min 8 characters)"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full rounded-lg bg-teal-700 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {authBusy ? "Creating account..." : "Register & Send Verification Code"}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          )}

          {/* Step B: Missing Child Report Form */}
          {user && !needsOtp && (
            <form onSubmit={handleSubmitReport} className="space-y-4">
              {submitError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Child&apos;s Name (optional if unknown)
                  </label>
                  <input
                    type="text"
                    value={childName}
                    onChange={(e) => setChildName(e.target.value)}
                    placeholder="e.g. Arafat Hossain"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Approx. Age (0–17)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={17}
                    value={approxAge}
                    onChange={(e) => setApproxAge(e.target.value)}
                    placeholder="e.g. 8"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gender *
                  </label>
                  <select
                    value={gender}
                    onChange={(e) =>
                      setGender(
                        e.target.value as "MALE" | "FEMALE" | "OTHER" | "UNKNOWN"
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  >
                    <option value="MALE">Male / ছেলে</option>
                    <option value="FEMALE">Female / মেয়ে</option>
                    <option value="OTHER">Other</option>
                    <option value="UNKNOWN">Unknown</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Date & Time Last Seen *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={lastSeenAt}
                    onChange={(e) => setLastSeenAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              {/* Photo Upload */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Child&apos;s Photograph (JPEG/PNG/WebP, max 5MB, EXIF location stripped automatically)
                </label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:bg-teal-50/40">
                    <Camera className="h-4 w-4 text-teal-700" />
                    {photoFile ? "Change Photo" : "Upload Photo"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        setPhotoFile(file);
                        setPhotoPreview(file ? URL.createObjectURL(file) : null);
                      }}
                    />
                  </label>
                  {photoPreview && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoPreview}
                      alt="Preview"
                      className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Last Known Location / Landmark *
                  </label>
                  <input
                    type="text"
                    required
                    value={lastSeenLandmark}
                    onChange={(e) => setLastSeenLandmark(e.target.value)}
                    placeholder="e.g. Near Bus Stand / Market Gate"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Village / Mohalla (optional)
                  </label>
                  <input
                    type="text"
                    value={villageName}
                    onChange={(e) => setVillageName(e.target.value)}
                    placeholder="Village or neighborhood name"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Physical Description *
                </label>
                <textarea
                  required
                  rows={2}
                  value={physicalDescription}
                  onChange={(e) => setPhysicalDescription(e.target.value)}
                  placeholder="Height, hair, complexion, distinguishing marks, spoken language..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Clothing Description *
                </label>
                <textarea
                  required
                  rows={2}
                  value={clothingDescription}
                  onChange={(e) => setClothingDescription(e.target.value)}
                  placeholder="Shirt/dress color, footwear, school bag or accessories..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Additional Information
                </label>
                <textarea
                  rows={2}
                  value={additionalNotes}
                  onChange={(e) => setAdditionalNotes(e.target.value)}
                  placeholder="Circumstances, direction last seen heading, medical needs..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              {/* Confidential Guardian Contact Section */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Lock className="h-3.5 w-3.5 text-teal-700" />
                  Confidential Reporter / Guardian Contact (Never Published Publicly)
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={reporterContactName}
                    onChange={(e) => setReporterContactName(e.target.value)}
                    placeholder="Contact Person Name *"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                  <input
                    type="text"
                    required
                    value={relationshipToChild}
                    onChange={(e) => setRelationshipToChild(e.target.value)}
                    placeholder="Relationship (e.g. Mother, Father) *"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                  <input
                    type="tel"
                    required
                    value={reporterPhonePrimary}
                    onChange={(e) => setReporterPhonePrimary(e.target.value)}
                    placeholder="Primary Phone (01XXXXXXXXX) *"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                  <input
                    type="tel"
                    value={reporterPhoneSecondary}
                    onChange={(e) => setReporterPhoneSecondary(e.target.value)}
                    placeholder="Secondary Phone (optional)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <input
                  type="text"
                  value={exactResidentialAddress}
                  onChange={(e) => setExactResidentialAddress(e.target.value)}
                  placeholder="Exact Residential Address (for moderator verification only; never public)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              {/* Anti-Spam & Truthfulness Confirmation */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={humanConfirmed}
                  onChange={(e) => setHumanConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                />
                <span>
                  I confirm this missing-child report is truthful, I am authorized to submit it, and I understand it will be reviewed by moderators before public publication.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {submitting ? "Submitting..." : "Submit Report for Verification"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
