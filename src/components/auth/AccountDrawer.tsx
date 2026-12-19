"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Edit3, LogOut, Shield, UserCheck, X } from "lucide-react";
import type { AuthUser, OwnerOrAdminReport } from "@/types/platform";

interface AccountDrawerProps {
  user: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
  onClose: () => void;
  onFocusReport: (report: OwnerOrAdminReport) => void;
}

export function AccountDrawer({
  user,
  onAuthChange,
  onClose,
  onFocusReport,
}: AccountDrawerProps) {
  const [tab, setTab] = useState<"reports" | "profile">("reports");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpChannel, setOtpChannel] = useState<"EMAIL" | "PHONE">("EMAIL");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [myReports, setMyReports] = useState<OwnerOrAdminReport[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLandmark, setEditLandmark] = useState("");
  const [editNotes, setEditNotes] = useState("");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/reports")
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (!cancelled) setMyReports(d.items ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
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
        setError(data.error ?? "Sign in failed.");
        return;
      }
      onAuthChange(data.user);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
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
        setError(data.error ?? "Registration failed.");
        return;
      }
      onAuthChange(data.user);
      setOtpChannel(data.verificationRequired.channel);
      setDevOtp(data.verificationRequired.devCodePreview ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: otpChannel, code: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Invalid code.");
        return;
      }
      if (user) onAuthChange({ ...user, isVerified: true });
      setDevOtp(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onAuthChange(data.user);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveReportEdit(reportId: string, markFound = false) {
    const res = await fetch(`/api/reports/${reportId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        markFound
          ? { markFound: true }
          : { lastSeenLandmark: editLandmark, additionalNotes: editNotes }
      ),
    });
    if (res.ok) {
      setEditingId(null);
      const listRes = await fetch("/api/reports");
      if (listRes.ok) {
        const d = await listRes.json();
        setMyReports(d.items ?? []);
      }
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    onAuthChange(null);
    onClose();
  }

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="text-base font-bold text-slate-900">
          {user ? user.fullName : "Reporter Account"}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 thin-scroll">
        {error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {!user ? (
          <div className="space-y-4">
            <div className="flex gap-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setAuthMode("login")}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
                  authMode === "login" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("register")}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
                  authMode === "register" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Register
              </button>
            </div>

            {authMode === "login" ? (
              <form onSubmit={handleLogin} className="space-y-3">
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Email or Phone (01XXXXXXXXX)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  {busy ? "Signing in..." : "Sign In"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (01XXXXXXXXX)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 8 chars)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-teal-700 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  {busy ? "Creating Account..." : "Create Account"}
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {!user.isVerified && (
              <form
                onSubmit={handleVerifyOtp}
                className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3"
              >
                <p className="text-xs font-semibold text-amber-900">
                  Account unverified — verify OTP to unlock reporting.
                </p>
                {devOtp && (
                  <p className="font-mono-code text-xs text-amber-800">
                    Dev Code: {devOtp}
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="6-digit OTP"
                    className="flex-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Verify
                  </button>
                </div>
              </form>
            )}

            <div className="flex gap-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab("reports")}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
                  tab === "reports" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                My Reports ({myReports.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFullName(user.fullName);
                  setTab("profile");
                }}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold ${
                  tab === "profile" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Profile
              </button>
            </div>

            {tab === "reports" ? (
              <div className="space-y-3">
                {myReports.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                    You have not submitted any missing-child reports yet.
                  </p>
                ) : (
                  myReports.map((r) => (
                    <div
                      key={r.id}
                      className="space-y-2 rounded-xl border border-slate-200 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-code font-bold text-slate-700">
                          {r.caseCode}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          {r.status}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {r.childName ?? "Unknown Name"}
                      </p>
                      <p className="text-slate-600">
                        {r.lastSeenLandmark} • {r.upazila.nameEn}, {r.district.nameEn}
                      </p>
                      {r.rejectionReason && (
                        <p className="rounded bg-red-50 p-2 text-red-700">
                          Moderator note: {r.rejectionReason}
                        </p>
                      )}

                      {editingId === r.id ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={editLandmark}
                            onChange={(e) => setEditLandmark(e.target.value)}
                            className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs"
                          />
                          <textarea
                            rows={2}
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveReportEdit(r.id, false)}
                              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onFocusReport(r)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            View on Map
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(r.id);
                              setEditLandmark(r.lastSeenLandmark);
                              setEditNotes(r.additionalNotes ?? "");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3 w-3" />
                            Edit
                          </button>
                          {r.status !== "FOUND" && (
                            <button
                              type="button"
                              onClick={() => handleSaveReportEdit(r.id, true)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Mark Found
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <form onSubmit={handleUpdateProfile} className="space-y-3 text-xs">
                <div className="flex items-center gap-2 rounded-xl bg-teal-50 p-3 text-teal-900">
                  <UserCheck className="h-4 w-4 text-teal-700" />
                  <span>
                    Verified: <strong>{user.isVerified ? "Yes" : "Pending"}</strong> • Role:{" "}
                    <strong>{user.role}</strong>
                  </span>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-teal-700 px-4 py-2 font-semibold text-white"
                >
                  Save Profile
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {user && (
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
          {(user.role === "ADMIN" || user.role === "MODERATOR") && (
            <a
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Shield className="h-3.5 w-3.5" />
              Open Admin Map
            </a>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}
