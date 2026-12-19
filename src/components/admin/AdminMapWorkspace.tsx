"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MapPin,
  Search,
  Shield,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { BangladeshMap } from "@/components/map/BangladeshMap";
import type {
  AdminBoundaryMode,
  AuthUser,
  Locale,
  MapBasemap,
  OwnerOrAdminReport,
} from "@/types/platform";

interface AdminMapWorkspaceProps {
  initialUser: AuthUser | null;
}

interface AdminUserRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: "USER" | "MODERATOR" | "ADMIN";
  isVerified: boolean;
  isSuspended: boolean;
  reportCount: number;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  actorName: string | null;
  actorRole: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface GeoPlaceRow {
  id: string;
  featureType: string;
  nameEn: string;
  nameBn: string | null;
  postcode: string | null;
  lat: number;
  lng: number;
  upazilaEn: string | null;
  districtEn: string | null;
}

export function AdminMapWorkspace({ initialUser }: AdminMapWorkspaceProps) {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  const [locale, setLocale] = useState<Locale>("en");
  const [basemap, setBasemap] = useState<MapBasemap>("standard");
  const [boundaryMode, setBoundaryMode] = useState<AdminBoundaryMode>("auto");

  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "PENDING_REVIEW" | "APPROVED" | "FOUND" | "REJECTED"
  >("PENDING_REVIEW");
  const [searchQuery, setSearchQuery] = useState("");
  const [reports, setReports] = useState<OwnerOrAdminReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [selectedReport, setSelectedReport] = useState<OwnerOrAdminReport | null>(null);
  const [reportHistory, setReportHistory] = useState<
    Array<{
      id: string;
      fromStatus: string | null;
      toStatus: string;
      note: string | null;
      createdAt: string;
      actorName: string;
    }>
  >([]);

  // Editable moderation fields
  const [editChildName, setEditChildName] = useState("");
  const [editLandmark, setEditLandmark] = useState("");
  const [editPhysical, setEditPhysical] = useState("");
  const [editClothing, setEditClothing] = useState("");
  const [editNote, setEditNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [moderating, setModerating] = useState(false);

  // Map navigation & pin
  const [selectedPoint, setSelectedPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat?: number;
    lng?: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  // Overlay Management Drawers (on-demand without leaving map)
  const [activeOverlay, setActiveOverlay] = useState<"users" | "geo" | "audit" | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [geoPlaces, setGeoPlaces] = useState<GeoPlaceRow[]>([]);
  const [newPlaceType, setNewPlaceType] = useState<
    "VILLAGE" | "LANDMARK" | "RIVER" | "ROAD" | "POST_OFFICE"
  >("VILLAGE");
  const [newPlaceEn, setNewPlaceEn] = useState("");
  const [newPlaceBn, setNewPlaceBn] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const isAuthorized =
    Boolean(user) && (user?.role === "ADMIN" || user?.role === "MODERATOR");

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((cur) => (cur === text ? null : cur)), 4500);
  }, []);

  const fetchReports = useCallback(async () => {
    if (!isAuthorized) return;
    setLoadingReports(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "200");
      const res = await fetch(`/api/admin/reports?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setReports(d.items ?? []);
      }
    } finally {
      setLoadingReports(false);
    }
  }, [isAuthorized, statusFilter, searchQuery]);

  useEffect(() => {
    if (!isAuthorized) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    params.set("limit", "200");

    fetch(`/api/admin/reports?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!cancelled && d?.items) setReports(d.items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingReports(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthorized, statusFilter, searchQuery]);

  function openReportInspector(rep: OwnerOrAdminReport) {
    setSelectedReport(rep);
    setEditChildName(rep.childName ?? "");
    setEditLandmark(rep.lastSeenLandmark);
    setEditPhysical(rep.physicalDescription);
    setEditClothing(rep.clothingDescription);
    setEditNote(rep.privateContact?.moderationInternalNote ?? "");
    setRejectReason(rep.rejectionReason ?? "");
    setFlyToTarget({
      lat: rep.exactLat,
      lng: rep.exactLng,
      zoom: 14.5,
      nonce: Date.now(),
    });
    fetch(`/api/admin/reports/${rep.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReportHistory(d?.history ?? []))
      .catch(() => {});
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: loginIdentifier,
          password: loginPassword,
          captchaToken: "dev-check:verified",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error ?? "Login failed.");
        return;
      }
      if (data.user?.role !== "ADMIN" && data.user?.role !== "MODERATOR") {
        setLoginError("This account does not have administrator permissions.");
        return;
      }
      setUser(data.user);
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleModerate(
    action: "APPROVE" | "REJECT" | "MARK_FOUND" | "ARCHIVE" | "UPDATE_FIELDS",
    extraVisibility?: boolean
  ) {
    if (!selectedReport) return;
    setModerating(true);
    try {
      const res = await fetch(`/api/admin/reports/${selectedReport.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason: action === "REJECT" ? rejectReason || "Verification failed" : undefined,
          moderationNote: editNote,
          isPubliclyVisible: extraVisibility,
          childName: editChildName.trim() || null,
          lastSeenLandmark: editLandmark,
          physicalDescription: editPhysical,
          clothingDescription: editClothing,
        }),
      });
      if (res.ok) {
        showToast(`Action ${action} completed for ${selectedReport.caseCode}.`);
        await fetchReports();
        setSelectedReport(null);
      } else {
        const err = await res.json();
        showToast(err.error ?? "Action failed.");
      }
    } finally {
      setModerating(false);
    }
  }

  async function handleDeleteReport() {
    if (!selectedReport) return;
    setModerating(true);
    try {
      const res = await fetch(`/api/admin/reports/${selectedReport.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast(`Removed report ${selectedReport.caseCode}.`);
        setSelectedReport(null);
        await fetchReports();
      }
    } finally {
      setModerating(false);
    }
  }

  async function openOverlay(tab: "users" | "geo" | "audit") {
    setActiveOverlay(tab);
    if (tab === "users") {
      const res = await fetch("/api/admin/users");
      if (res.ok) setUsersList((await res.json()).items ?? []);
    } else if (tab === "audit") {
      const res = await fetch("/api/admin/audit-logs?limit=100");
      if (res.ok) setAuditLogs((await res.json()).items ?? []);
    } else if (tab === "geo") {
      const res = await fetch("/api/admin/geo");
      if (res.ok) setGeoPlaces((await res.json()).items ?? []);
    }
  }

  async function handleToggleUserSuspend(u: AdminUserRow) {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSuspended: !u.isSuspended }),
    });
    if (res.ok) {
      showToast(`${u.fullName} ${!u.isSuspended ? "suspended" : "reactivated"}.`);
      openOverlay("users");
    }
  }

  async function handleCreateGeoPlace(e: React.FormEvent) {
    e.preventDefault();
    const lat = selectedPoint?.lat ?? 23.8103;
    const lng = selectedPoint?.lng ?? 90.4125;
    const res = await fetch("/api/admin/geo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        featureType: newPlaceType,
        nameEn: newPlaceEn,
        nameBn: newPlaceBn || null,
        lat,
        lng,
      }),
    });
    if (res.ok) {
      setNewPlaceEn("");
      setNewPlaceBn("");
      showToast("Geographical feature saved to PostGIS.");
      openOverlay("geo");
    }
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-100">
      {/* Map-First Admin Canvas */}
      <BangladeshMap
        locale={locale}
        basemap={basemap}
        boundaryMode={boundaryMode}
        reports={reports}
        selectedReportId={selectedReport?.id ?? null}
        selectedPoint={selectedPoint}
        highlightedBoundary={null}
        flyToTarget={flyToTarget}
        adminMode={true}
        onSelectReport={(id) => {
          const match = reports.find((r) => r.id === id);
          if (match) openReportInspector(match);
        }}
        onSelectMapPoint={(lat, lng) => setSelectedPoint({ lat, lng })}
      />

      {/* Admin Gate Overlay if not signed in as Admin/Moderator */}
      {!isAuthorized && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleAdminLogin}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-900">
                  Admin Map Workspace
                </h1>
                <p className="text-xs text-slate-500">
                  Sign in with an Administrator or Moderator account to open the map workspace.
                </p>
              </div>
            </div>

            {loginError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {loginError}
              </div>
            )}

            <input
              type="text"
              required
              value={loginIdentifier}
              onChange={(e) => setLoginIdentifier(e.target.value)}
              placeholder="Admin Email or Phone"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />
            <input
              type="password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Password"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
            />

            <div className="flex items-center justify-between gap-3">
              <Link
                href="/"
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                ← Back to Public Map
              </Link>
              <button
                type="submit"
                disabled={loginBusy}
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {loginBusy ? "Signing In..." : "Enter Admin Map"}
              </button>
            </div>
          </form>
        </div>
      )}

      {isAuthorized && (
        <>
          {/* Left Floating Moderation Queue */}
          <aside className="absolute bottom-4 left-4 top-4 z-20 flex w-[360px] flex-col overflow-hidden rounded-2xl glass-panel">
            <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-amber-600" />
                <span className="text-sm font-extrabold text-slate-900">
                  Admin Map Workspace
                </span>
              </div>
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3 w-3" />
                Public Map
              </Link>
            </div>

            <div className="space-y-2.5 border-b border-slate-200/70 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search case code, child name, landmark..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-teal-600"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { key: "PENDING_REVIEW", label: "Pending" },
                    { key: "APPROVED", label: "Approved" },
                    { key: "FOUND", label: "Found" },
                    { key: "REJECTED", label: "Rejected" },
                    { key: "ALL", label: "All" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setStatusFilter(s.key)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      statusFilter === s.key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3 thin-scroll">
              {loadingReports ? (
                <div className="flex items-center justify-center py-10 text-xs text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading reports...
                </div>
              ) : reports.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  No reports match the active filter.
                </div>
              ) : (
                reports.map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => openReportInspector(rep)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selectedReport?.id === rep.id
                        ? "border-teal-600 bg-teal-50/70"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-code text-[11px] font-bold text-slate-700">
                        {rep.caseCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rep.status === "PENDING_REVIEW"
                            ? "bg-amber-100 text-amber-800"
                            : rep.status === "APPROVED"
                              ? "bg-red-100 text-red-800"
                              : rep.status === "FOUND"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {rep.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-slate-900">
                      {rep.childName ?? "Unknown Name"}{" "}
                      {rep.approxAge !== null ? `(${rep.approxAge}y)` : ""}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-600">
                      {rep.lastSeenLandmark} • {rep.upazila.nameEn}, {rep.district.nameEn}
                    </p>
                  </button>
                ))
              )}
            </div>
          </aside>

          {/* Top-Right Floating Admin Workspace Tools */}
          <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openOverlay("users")}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 glass-panel hover:bg-white"
            >
              <Users className="h-3.5 w-3.5 text-teal-700" />
              Users
            </button>
            <button
              type="button"
              onClick={() => openOverlay("geo")}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 glass-panel hover:bg-white"
            >
              <Database className="h-3.5 w-3.5 text-teal-700" />
              Geo Data
            </button>
            <button
              type="button"
              onClick={() => openOverlay("audit")}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 glass-panel hover:bg-white"
            >
              <Activity className="h-3.5 w-3.5 text-teal-700" />
              Activity Logs
            </button>
            <select
              aria-label="Basemap"
              value={basemap}
              onChange={(e) => setBasemap(e.target.value as MapBasemap)}
              className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-700 glass-panel outline-none"
            >
              <option value="standard">Standard Map</option>
              <option value="clean">Clean Light</option>
              <option value="satellite">Satellite</option>
            </select>
            <select
              aria-label="Boundaries"
              value={boundaryMode}
              onChange={(e) => setBoundaryMode(e.target.value as AdminBoundaryMode)}
              className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-700 glass-panel outline-none"
            >
              <option value="auto">Auto Boundaries</option>
              <option value="division">Divisions</option>
              <option value="district">Districts</option>
              <option value="upazila">Upazilas</option>
              <option value="union">Unions</option>
            </select>
            <button
              type="button"
              onClick={() => setLocale((l) => (l === "en" ? "bn" : "en"))}
              className="rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 glass-panel"
            >
              {locale === "en" ? "বাংলা" : "EN"}
            </button>
          </div>

          {/* Right Admin Case Inspector Drawer */}
          {selectedReport && (
            <aside className="absolute bottom-4 right-4 top-16 z-30 flex w-[430px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <div>
                  <span className="font-mono-code text-xs font-bold text-slate-700">
                    {selectedReport.caseCode}
                  </span>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Moderation & Verification
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReport(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs thin-scroll">
                {selectedReport.photoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedReport.photoUrl}
                    alt="Report subject"
                    className="h-48 w-full rounded-xl border border-slate-200 object-cover"
                  />
                )}

                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <MapPin className="h-3.5 w-3.5 text-teal-700" />
                    Exact Reported Point:{" "}
                    <span className="font-mono-code">
                      {selectedReport.exactLat.toFixed(5)},{" "}
                      {selectedReport.exactLng.toFixed(5)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {[
                      selectedReport.villageName,
                      selectedReport.union?.nameEn,
                      selectedReport.upazila.nameEn,
                      selectedReport.district.nameEn,
                      selectedReport.division.nameEn,
                    ]
                      .filter(Boolean)
                      .join(" → ")}
                  </p>
                </div>

                {/* Confidential Guardian Contact */}
                {selectedReport.privateContact && (
                  <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-amber-950">
                    <div className="flex items-center gap-1.5 font-bold">
                      <Lock className="h-3.5 w-3.5" />
                      Confidential Reporter Contact
                    </div>
                    <p>
                      <strong>Name:</strong>{" "}
                      {selectedReport.privateContact.reporterContactName} (
                      {selectedReport.privateContact.relationshipToChild})
                    </p>
                    <p>
                      <strong>Phone:</strong>{" "}
                      {selectedReport.privateContact.reporterPhonePrimary}
                      {selectedReport.privateContact.reporterPhoneSecondary
                        ? `, ${selectedReport.privateContact.reporterPhoneSecondary}`
                        : ""}
                    </p>
                    {selectedReport.privateContact.exactResidentialAddress && (
                      <p>
                        <strong>Address:</strong>{" "}
                        {selectedReport.privateContact.exactResidentialAddress}
                      </p>
                    )}
                  </div>
                )}

                {/* Editable Report Fields */}
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-700">
                    Child Name
                  </label>
                  <input
                    type="text"
                    value={editChildName}
                    onChange={(e) => setEditChildName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <label className="block font-semibold text-slate-700">
                    Last Known Landmark
                  </label>
                  <input
                    type="text"
                    value={editLandmark}
                    onChange={(e) => setEditLandmark(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <label className="block font-semibold text-slate-700">
                    Physical Description
                  </label>
                  <textarea
                    rows={2}
                    value={editPhysical}
                    onChange={(e) => setEditPhysical(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <label className="block font-semibold text-slate-700">
                    Clothing Description
                  </label>
                  <textarea
                    rows={2}
                    value={editClothing}
                    onChange={(e) => setEditClothing(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <label className="block font-semibold text-slate-700">
                    Internal Moderator Note
                  </label>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Verification call outcome..."
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <label className="block font-semibold text-slate-700">
                    Rejection Reason (if rejecting)
                  </label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason shown to reporter if rejected"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>

                {/* History */}
                {reportHistory.length > 0 && (
                  <div className="space-y-1 border-t border-slate-100 pt-2">
                    <p className="font-bold text-slate-700">Status History</p>
                    {reportHistory.map((h) => (
                      <div key={h.id} className="text-[11px] text-slate-600">
                        <span className="font-semibold">{h.toStatus}</span> by{" "}
                        {h.actorName} ({new Date(h.createdAt).toLocaleString()})
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Moderation Action Bar */}
              <div className="grid grid-cols-2 gap-2 border-t border-slate-100 bg-slate-50 p-3">
                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate("APPROVE", true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 py-2 text-xs font-bold text-white hover:bg-teal-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve & Publish
                </button>
                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate("REJECT", false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2 text-xs font-bold text-white hover:bg-amber-700"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate("UPDATE_FIELDS")}
                  className="rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Save Edits
                </button>
                <button
                  type="button"
                  disabled={moderating}
                  onClick={() =>
                    handleModerate(
                      "UPDATE_FIELDS",
                      !selectedReport.isPubliclyVisible
                    )
                  }
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {selectedReport.isPubliclyVisible ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Hide Publicly
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Make Public
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={moderating}
                  onClick={() => handleModerate("MARK_FOUND", true)}
                  className="rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Mark Found
                </button>
                <button
                  type="button"
                  disabled={moderating}
                  onClick={handleDeleteReport}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-200 bg-red-50 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </aside>
          )}

          {/* On-Demand Admin Management Overlays */}
          {activeOverlay && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs">
              <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <h2 className="text-base font-bold text-slate-900">
                    {activeOverlay === "users"
                      ? "User Accounts Management"
                      : activeOverlay === "geo"
                        ? "Geographical Features Manager"
                        : "System Activity Audit Logs"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveOverlay(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 text-xs thin-scroll">
                  {activeOverlay === "users" && (
                    <div className="space-y-2">
                      {usersList.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                        >
                          <div>
                            <p className="font-bold text-slate-900">
                              {u.fullName}{" "}
                              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
                                {u.role}
                              </span>
                            </p>
                            <p className="text-slate-500">
                              {u.email ?? u.phone} • Reports: {u.reportCount} • Verified:{" "}
                              {u.isVerified ? "Yes" : "No"}
                            </p>
                          </div>
                          {u.id !== user?.id && (
                            <button
                              type="button"
                              onClick={() => handleToggleUserSuspend(u)}
                              className={`rounded-lg px-3 py-1.5 font-semibold ${
                                u.isSuspended
                                  ? "bg-emerald-600 text-white"
                                  : "bg-red-50 text-red-700 hover:bg-red-100"
                              }`}
                            >
                              {u.isSuspended ? "Unsuspend" : "Suspend"}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {activeOverlay === "geo" && (
                    <div className="space-y-4">
                      <form
                        onSubmit={handleCreateGeoPlace}
                        className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4"
                      >
                        <select
                          value={newPlaceType}
                          onChange={(e) =>
                            setNewPlaceType(
                              e.target.value as
                                | "VILLAGE"
                                | "LANDMARK"
                                | "RIVER"
                                | "ROAD"
                                | "POST_OFFICE"
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-2"
                        >
                          <option value="VILLAGE">Village</option>
                          <option value="LANDMARK">Landmark</option>
                          <option value="POST_OFFICE">Post Office</option>
                          <option value="RIVER">River</option>
                          <option value="ROAD">Road</option>
                        </select>
                        <input
                          type="text"
                          required
                          value={newPlaceEn}
                          onChange={(e) => setNewPlaceEn(e.target.value)}
                          placeholder="Name (English)"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                        />
                        <input
                          type="text"
                          value={newPlaceBn}
                          onChange={(e) => setNewPlaceBn(e.target.value)}
                          placeholder="নাম (বাংলা)"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-teal-700 px-3 py-2 font-bold text-white"
                        >
                          Add at Map Pin
                        </button>
                      </form>

                      <div className="space-y-2">
                        {geoPlaces.map((g) => (
                          <div
                            key={g.id}
                            className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5"
                          >
                            <div>
                              <p className="font-bold text-slate-900">
                                {g.nameEn} {g.nameBn ? `(${g.nameBn})` : ""}
                              </p>
                              <p className="text-slate-500">
                                {g.featureType} • {g.upazilaEn ?? ""}{" "}
                                {g.districtEn ? `, ${g.districtEn}` : ""} •{" "}
                                {g.lat.toFixed(4)}, {g.lng.toFixed(4)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveOverlay(null);
                                setFlyToTarget({
                                  lat: g.lat,
                                  lng: g.lng,
                                  zoom: 15,
                                  nonce: Date.now(),
                                });
                              }}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50"
                            >
                              Locate
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeOverlay === "audit" && (
                    <div className="space-y-2">
                      {auditLogs.map((a) => (
                        <div
                          key={a.id}
                          className="rounded-xl border border-slate-200 p-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono-code font-bold text-slate-800">
                              {a.action}
                            </span>
                            <span className="text-slate-400">
                              {new Date(a.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-600">
                            Actor: {a.actorName ?? "System"} ({a.actorRole ?? "—"}) • Target:{" "}
                            {a.targetType}/{a.targetId}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
    </main>
  );
}
