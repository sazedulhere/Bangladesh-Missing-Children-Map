"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Globe2,
  Layers,
  MapPin,
  PlusCircle,
  Search,
  Shield,
  SlidersHorizontal,
  UserCircle2,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import { BangladeshMap } from "@/components/map/BangladeshMap";
import { SearchNavigator } from "@/components/map/SearchNavigator";
import { ReportDetailPanel } from "@/components/reports/ReportDetailPanel";
import { ReportChildModal } from "@/components/reports/ReportChildModal";
import { AccountDrawer } from "@/components/auth/AccountDrawer";
import type {
  AdminBoundaryMode,
  AuthUser,
  GeoUnitOption,
  Locale,
  MapBasemap,
  PlaceOption,
  PublicMissingReport,
  ResolvedMapLocation,
  SearchLocationResult,
} from "@/types/platform";

interface MapPlatformProps {
  initialDivisions: GeoUnitOption[];
  initialReports: PublicMissingReport[];
  initialUser: AuthUser | null;
}

export function MapPlatform({
  initialDivisions,
  initialReports,
  initialUser,
}: MapPlatformProps) {
  const [locale, setLocale] = useState<Locale>("en");
  const msg = t(locale);

  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [basemap, setBasemap] = useState<MapBasemap>("standard");
  const [boundaryMode, setBoundaryMode] = useState<AdminBoundaryMode>("auto");
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  // Geographical Hierarchy State
  const [divisions] = useState<GeoUnitOption[]>(initialDivisions);
  const [districts, setDistricts] = useState<GeoUnitOption[]>([]);
  const [upazilas, setUpazilas] = useState<GeoUnitOption[]>([]);
  const [unions, setUnions] = useState<GeoUnitOption[]>([]);
  const [places, setPlaces] = useState<PlaceOption[]>([]);

  const [selectedDivisionId, setSelectedDivisionId] = useState<number | null>(null);
  const [selectedDistrictId, setSelectedDistrictId] = useState<number | null>(null);
  const [selectedUpazilaId, setSelectedUpazilaId] = useState<number | null>(null);
  const [selectedUnionId, setSelectedUnionId] = useState<number | null>(null);

  // Filters & Reports
  const [statusFilter, setStatusFilter] = useState<"ALL_PUBLIC" | "APPROVED" | "FOUND">("ALL_PUBLIC");
  const [genderFilter, setGenderFilter] = useState<string>("");
  const [reports, setReports] = useState<PublicMissingReport[]>(initialReports);

  // Active Selection & Map Navigation
  const [selectedReport, setSelectedReport] = useState<PublicMissingReport | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [resolvedLocation, setResolvedLocation] = useState<ResolvedMapLocation | null>(null);
  const [highlightedBoundary, setHighlightedBoundary] = useState<GeoJSON.Feature | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat?: number;
    lng?: number;
    zoom?: number;
    bbox?: [number, number, number, number] | null;
    nonce: number;
  } | null>(null);

  // Modals & Drawers
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((text: string) => {
    setToastMessage(text);
    setTimeout(() => setToastMessage((cur) => (cur === text ? null : cur)), 5500);
  }, []);

  // Reload public reports when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedDivisionId) params.set("divisionId", String(selectedDivisionId));
    if (selectedDistrictId) params.set("districtId", String(selectedDistrictId));
    if (selectedUpazilaId) params.set("upazilaId", String(selectedUpazilaId));
    if (selectedUnionId) params.set("unionId", String(selectedUnionId));
    if (statusFilter !== "ALL_PUBLIC") params.set("status", statusFilter);
    if (genderFilter) params.set("gender", genderFilter);
    params.set("limit", "200");

    fetch(`/api/reports/public?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.items) setReports(d.items);
      })
      .catch(() => {});
  }, [
    selectedDivisionId,
    selectedDistrictId,
    selectedUpazilaId,
    selectedUnionId,
    statusFilter,
    genderFilter,
  ]);

  const highlightBoundary = useCallback(
    async (level: "division" | "district" | "upazila" | "union", id: number) => {
      try {
        const res = await fetch(`/api/locations/boundary?level=${level}&id=${id}`);
        if (res.ok) {
          const feature = (await res.json()) as GeoJSON.Feature;
          setHighlightedBoundary(feature);
        }
      } catch {
        // ignore boundary fetch failure
      }
    },
    []
  );

  const handleMapPointSelect = useCallback(
    async (lat: number, lng: number) => {
      setSelectedPoint({ lat, lng });
      setSelectedReport(null);
      try {
        const res = await fetch(`/api/locations/resolve?lat=${lat}&lng=${lng}`);
        if (res.ok) {
          const data = (await res.json()) as ResolvedMapLocation;
          setResolvedLocation(data);
        } else {
          setResolvedLocation(null);
        }
      } catch {
        setResolvedLocation(null);
      }
    },
    []
  );

  const handleSelectReport = useCallback(
    async (reportId: string) => {
      const localMatch = reports.find((r) => r.id === reportId);
      if (localMatch) {
        setSelectedReport(localMatch);
        return;
      }
      const res = await fetch(`/api/reports/${reportId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.report) setSelectedReport(data.report);
      }
    },
    [reports]
  );

  async function handleSelectDivision(node: GeoUnitOption | null) {
    setSelectedDivisionId(node?.id ?? null);
    setSelectedDistrictId(null);
    setSelectedUpazilaId(null);
    setSelectedUnionId(null);
    setDistricts([]);
    setUpazilas([]);
    setUnions([]);
    setPlaces([]);

    if (!node) {
      setHighlightedBoundary(null);
      setFlyToTarget({
        bbox: [88.01, 20.55, 92.68, 26.64],
        nonce: Date.now(),
      });
      return;
    }

    setFlyToTarget({ lat: node.lat, lng: node.lng, bbox: node.bbox, nonce: Date.now() });
    highlightBoundary("division", node.id);
    const res = await fetch(`/api/locations/hierarchy?level=district&parentId=${node.id}`);
    if (res.ok) {
      const d = await res.json();
      setDistricts(d.items ?? []);
    }
  }

  async function handleSelectDistrict(node: GeoUnitOption | null) {
    setSelectedDistrictId(node?.id ?? null);
    setSelectedUpazilaId(null);
    setSelectedUnionId(null);
    setUpazilas([]);
    setUnions([]);
    setPlaces([]);
    if (!node) return;

    setFlyToTarget({ lat: node.lat, lng: node.lng, bbox: node.bbox, nonce: Date.now() });
    highlightBoundary("district", node.id);
    const res = await fetch(`/api/locations/hierarchy?level=upazila&parentId=${node.id}`);
    if (res.ok) {
      const d = await res.json();
      setUpazilas(d.items ?? []);
    }
  }

  async function handleSelectUpazila(node: GeoUnitOption | null) {
    setSelectedUpazilaId(node?.id ?? null);
    setSelectedUnionId(null);
    setUnions([]);
    setPlaces([]);
    if (!node) return;

    setFlyToTarget({ lat: node.lat, lng: node.lng, bbox: node.bbox, nonce: Date.now() });
    highlightBoundary("upazila", node.id);
    const [unionRes, placeRes] = await Promise.all([
      fetch(`/api/locations/hierarchy?level=union&parentId=${node.id}`),
      fetch(`/api/locations/hierarchy?level=place&parentType=upazila&parentId=${node.id}`),
    ]);
    if (unionRes.ok) {
      const d = await unionRes.json();
      setUnions(d.items ?? []);
    }
    if (placeRes.ok) {
      const p = await placeRes.json();
      setPlaces(p.items ?? []);
    }
  }

  async function handleSelectUnion(node: GeoUnitOption | null) {
    setSelectedUnionId(node?.id ?? null);
    if (!node) return;
    setFlyToTarget({
      lat: node.lat,
      lng: node.lng,
      zoom: 13.5,
      bbox: node.bbox,
      nonce: Date.now(),
    });
    highlightBoundary("union", node.id);
    const placeRes = await fetch(
      `/api/locations/hierarchy?level=place&parentType=union&parentId=${node.id}`
    );
    if (placeRes.ok) {
      const p = await placeRes.json();
      if ((p.items ?? []).length > 0) setPlaces(p.items);
    }
  }

  function handleSelectPlace(place: PlaceOption) {
    setFlyToTarget({ lat: place.lat, lng: place.lng, zoom: 14.8, nonce: Date.now() });
    handleMapPointSelect(place.lat, place.lng);
    setMobileSearchOpen(false);
  }

  function handleSelectSearchResult(item: SearchLocationResult) {
    setFlyToTarget({
      lat: item.lat,
      lng: item.lng,
      bbox: item.level === "place" ? null : item.bbox,
      zoom: item.level === "place" ? 14.6 : undefined,
      nonce: Date.now(),
    });
    if (item.level !== "place") {
      highlightBoundary(item.level, item.id);
    } else {
      handleMapPointSelect(item.lat, item.lng);
    }
    setMobileSearchOpen(false);
  }

  function handleSelectCoordinateResult(resolved: ResolvedMapLocation) {
    setSelectedPoint({ lat: resolved.lat, lng: resolved.lng });
    setResolvedLocation(resolved);
    setFlyToTarget({
      lat: resolved.lat,
      lng: resolved.lng,
      zoom: 14.5,
      nonce: Date.now(),
    });
    setMobileSearchOpen(false);
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      showToast("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (
          latitude < 20.34 ||
          latitude > 26.64 ||
          longitude < 88.01 ||
          longitude > 92.68
        ) {
          showToast(
            "Your detected location appears outside Bangladesh. Showing Dhaka center."
          );
          setFlyToTarget({ lat: 23.8103, lng: 90.4125, zoom: 12, nonce: Date.now() });
          handleMapPointSelect(23.8103, 90.4125);
          return;
        }
        setFlyToTarget({ lat: latitude, lng: longitude, zoom: 14.5, nonce: Date.now() });
        handleMapPointSelect(latitude, longitude);
      },
      () => {
        showToast("Location permission denied or unavailable.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function handleResetAll() {
    setSelectedDivisionId(null);
    setSelectedDistrictId(null);
    setSelectedUpazilaId(null);
    setSelectedUnionId(null);
    setDistricts([]);
    setUpazilas([]);
    setUnions([]);
    setPlaces([]);
    setStatusFilter("ALL_PUBLIC");
    setGenderFilter("");
    setHighlightedBoundary(null);
    setSelectedPoint(null);
    setResolvedLocation(null);
    setFlyToTarget({ bbox: [88.01, 20.55, 92.68, 26.64], nonce: Date.now() });
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-100">
      {/* Full-Viewport Interactive Map */}
      <BangladeshMap
        locale={locale}
        basemap={basemap}
        boundaryMode={boundaryMode}
        reports={reports}
        selectedReportId={selectedReport?.id ?? null}
        selectedPoint={selectedPoint}
        highlightedBoundary={highlightedBoundary}
        flyToTarget={flyToTarget}
        onSelectReport={handleSelectReport}
        onSelectMapPoint={handleMapPointSelect}
      />

      {/* DESKTOP LEFT SIDEBAR (Search & Hierarchy Navigator) */}
      <aside
        className={`pointer-events-auto absolute left-4 top-4 bottom-4 z-20 hidden w-[372px] flex-col overflow-hidden rounded-2xl glass-panel transition-transform duration-300 lg:flex ${
          sidebarOpen ? "translate-x-0" : "-translate-x-[400px]"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 text-xs font-extrabold text-white">
                BD
              </span>
              <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-900">
                {msg.brandTitle}
              </h1>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">
              {msg.brandSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Collapse sidebar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 thin-scroll">
          <SearchNavigator
            locale={locale}
            divisions={divisions}
            districts={districts}
            upazilas={upazilas}
            unions={unions}
            places={places}
            selectedDivisionId={selectedDivisionId}
            selectedDistrictId={selectedDistrictId}
            selectedUpazilaId={selectedUpazilaId}
            selectedUnionId={selectedUnionId}
            statusFilter={statusFilter}
            genderFilter={genderFilter}
            reportCount={reports.length}
            onSelectDivision={handleSelectDivision}
            onSelectDistrict={handleSelectDistrict}
            onSelectUpazila={handleSelectUpazila}
            onSelectUnion={handleSelectUnion}
            onSelectPlace={handleSelectPlace}
            onSelectSearchResult={handleSelectSearchResult}
            onSelectCoordinateResult={handleSelectCoordinateResult}
            onStatusFilterChange={setStatusFilter}
            onGenderFilterChange={setGenderFilter}
            onResetAll={handleResetAll}
          />

          {/* Compact Map Legend */}
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2.5 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
              {msg.statusMissing}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
              {msg.statusFound}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-teal-700" />
              Pin
            </span>
          </div>
        </div>

        <div className="border-t border-slate-200/70 bg-white/80 p-3">
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700"
          >
            <PlusCircle className="h-4 w-4" />
            {msg.reportMissingChild}
          </button>
        </div>
      </aside>

      {/* Re-open Sidebar Button on Desktop */}
      {!sidebarOpen && (
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="absolute left-4 top-4 z-20 hidden items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 glass-panel hover:bg-white lg:inline-flex"
        >
          <ChevronRight className="h-4 w-4 text-teal-700" />
          Search & Navigator
        </button>
      )}

      {/* DESKTOP TOP-RIGHT FLOATING ACTION BAR */}
      <div className="absolute right-4 top-4 z-20 hidden items-center gap-2 lg:flex">
        {/* Layer Controls */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLayersMenuOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 glass-panel hover:bg-white"
          >
            <Layers className="h-3.5 w-3.5 text-teal-700" />
            {msg.layers}
          </button>

          {layersMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Basemap Style
              </p>
              <div className="grid grid-cols-3 gap-1">
                {(["standard", "clean", "satellite"] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBasemap(b)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize ${
                      basemap === b
                        ? "bg-teal-700 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>

              <p className="mb-1.5 mt-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Boundary Overlay
              </p>
              <div className="grid grid-cols-3 gap-1">
                {(
                  ["auto", "division", "district", "upazila", "union", "off"] as const
                ).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBoundaryMode(mode)}
                    className={`rounded-lg py-1 text-[11px] font-semibold capitalize ${
                      boundaryMode === mode
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* GPS Location */}
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 glass-panel hover:bg-white"
        >
          <Crosshair className="h-3.5 w-3.5 text-teal-700" />
          {msg.myLocation}
        </button>

        {/* Language Toggle */}
        <button
          type="button"
          onClick={() => setLocale((l) => (l === "en" ? "bn" : "en"))}
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 glass-panel hover:bg-white"
        >
          <Globe2 className="h-3.5 w-3.5 text-teal-700" />
          {locale === "en" ? "বাংলা" : "EN"}
        </button>

        {/* Admin Workspace Link */}
        {user && (user.role === "ADMIN" || user.role === "MODERATOR") && (
          <a
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <Shield className="h-3.5 w-3.5 text-amber-400" />
            {msg.adminWorkspace}
          </a>
        )}

        {/* Account / My Reports */}
        <button
          type="button"
          onClick={() => setAccountDrawerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 glass-panel hover:bg-white"
        >
          <UserCircle2 className="h-4 w-4 text-teal-700" />
          {user ? msg.myReports : msg.signIn}
        </button>
      </div>

      {/* MOBILE TOP BAR */}
      <div className="absolute left-3 right-3 top-3 z-20 flex items-center gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          className="flex flex-1 items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs text-slate-600 glass-panel"
        >
          <Search className="h-4 w-4 shrink-0 text-teal-700" />
          <span className="truncate">{msg.searchPlaceholder}</span>
        </button>
        <button
          type="button"
          onClick={() => setLocale((l) => (l === "en" ? "bn" : "en"))}
          className="rounded-xl px-2.5 py-2.5 text-xs font-bold text-slate-800 glass-panel"
        >
          {locale === "en" ? "বাং" : "EN"}
        </button>
        <button
          type="button"
          onClick={() => setAccountDrawerOpen(true)}
          aria-label="Account"
          className="rounded-xl p-2.5 text-slate-800 glass-panel"
        >
          <UserCircle2 className="h-4 w-4 text-teal-700" />
        </button>
      </div>

      {/* MOBILE FLOATING GPS & LAYERS */}
      <div className="absolute bottom-36 right-3 z-20 flex flex-col gap-2 lg:hidden">
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          aria-label={msg.myLocation}
          className="rounded-xl p-2.5 text-slate-800 glass-panel"
        >
          <Crosshair className="h-4 w-4 text-teal-700" />
        </button>
        <button
          type="button"
          onClick={() =>
            setBasemap((b) =>
              b === "standard" ? "clean" : b === "clean" ? "satellite" : "standard"
            )
          }
          aria-label={msg.layers}
          className="rounded-xl p-2.5 text-slate-800 glass-panel"
        >
          <Layers className="h-4 w-4 text-teal-700" />
        </button>
      </div>

      {/* DESKTOP CONTEXTUAL SELECTED LOCATION BAR */}
      {selectedPoint && !selectedReport && (
        <div className="pointer-events-auto absolute bottom-5 left-1/2 z-20 hidden w-full max-w-xl -translate-x-1/2 items-center justify-between gap-4 rounded-2xl px-4 py-3 glass-panel lg:flex">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-teal-700" />
              <span className="text-xs font-bold text-slate-900">
                {msg.selectedPoint}
              </span>
              <span className="font-mono-code text-[11px] text-slate-500">
                {selectedPoint.lat.toFixed(4)}, {selectedPoint.lng.toFixed(4)}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-600">
              {resolvedLocation
                ? locale === "bn"
                  ? resolvedLocation.formattedBn
                  : resolvedLocation.formattedEn
                : "Resolving Bangladesh administrative area..."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-red-700"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {msg.reportHere}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPoint(null);
                setResolvedLocation(null);
              }}
              aria-label="Dismiss selection"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* DESKTOP RIGHT REPORT DETAIL PANEL */}
      {selectedReport && (
        <aside className="absolute bottom-4 right-4 top-16 z-30 hidden w-[410px] overflow-hidden rounded-2xl border border-slate-200 shadow-2xl lg:block">
          <ReportDetailPanel
            locale={locale}
            report={selectedReport}
            onClose={() => setSelectedReport(null)}
            onFocusLocation={(lat, lng) =>
              setFlyToTarget({ lat, lng, zoom: 14.8, nonce: Date.now() })
            }
          />
        </aside>
      )}

      {/* MOBILE BOTTOM SHEET */}
      <div
        className={`absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl transition-all duration-300 lg:hidden ${
          selectedReport
            ? "h-[74vh]"
            : mobileSheetExpanded
              ? "h-[56vh]"
              : "h-auto"
        }`}
      >
        <div
          onClick={() => !selectedReport && setMobileSheetExpanded((v) => !v)}
          className="flex cursor-pointer items-center justify-center py-2"
        >
          <span className="h-1 w-10 rounded-full bg-slate-300" />
        </div>

        {selectedReport ? (
          <div className="flex-1 overflow-hidden">
            <ReportDetailPanel
              locale={locale}
              report={selectedReport}
              onClose={() => setSelectedReport(null)}
              onFocusLocation={(lat, lng) => {
                setFlyToTarget({ lat, lng, zoom: 14.8, nonce: Date.now() });
                setSelectedReport(null);
              }}
            />
          </div>
        ) : (
          <div className="space-y-3 px-4 pb-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900">
                  {selectedPoint
                    ? resolvedLocation
                      ? locale === "bn"
                        ? resolvedLocation.formattedBn
                        : resolvedLocation.formattedEn
                      : `${selectedPoint.lat.toFixed(4)}, ${selectedPoint.lng.toFixed(4)}`
                    : `${reports.length} ${locale === "bn" ? "টি প্রকাশিত রিপোর্ট" : "Public Reports"}`}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {msg.clickMapHint}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Report
              </button>
            </div>

            {mobileSheetExpanded && (
              <div className="max-h-60 space-y-2 overflow-y-auto border-t border-slate-100 pt-2 thin-scroll">
                {reports.slice(0, 15).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedReport(r)}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-2.5 text-left text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">
                        {r.childName ?? msg.unknownName} • {r.caseCode}
                      </p>
                      <p className="truncate text-slate-500">
                        {r.lastSeenLandmark} ({r.district.nameEn})
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MOBILE FULL-SCREEN SEARCH & HIERARCHY OVERLAY */}
      {mobileSearchOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white p-4 lg:hidden">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
              <SlidersHorizontal className="h-4 w-4 text-teal-700" />
              Search & Explore Bangladesh
            </span>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto thin-scroll">
            <SearchNavigator
              locale={locale}
              divisions={divisions}
              districts={districts}
              upazilas={upazilas}
              unions={unions}
              places={places}
              selectedDivisionId={selectedDivisionId}
              selectedDistrictId={selectedDistrictId}
              selectedUpazilaId={selectedUpazilaId}
              selectedUnionId={selectedUnionId}
              statusFilter={statusFilter}
              genderFilter={genderFilter}
              reportCount={reports.length}
              onSelectDivision={handleSelectDivision}
              onSelectDistrict={handleSelectDistrict}
              onSelectUpazila={handleSelectUpazila}
              onSelectUnion={handleSelectUnion}
              onSelectPlace={handleSelectPlace}
              onSelectSearchResult={handleSelectSearchResult}
              onSelectCoordinateResult={handleSelectCoordinateResult}
              onStatusFilterChange={setStatusFilter}
              onGenderFilterChange={setGenderFilter}
              onResetAll={handleResetAll}
            />
          </div>
        </div>
      )}

      {/* MISSING CHILD REPORTING MODAL */}
      {reportModalOpen && (
        <ReportChildModal
          locale={locale}
          user={user}
          selectedLocation={resolvedLocation}
          selectedPoint={selectedPoint}
          onAuthChange={setUser}
          onClose={() => setReportModalOpen(false)}
          onSubmitted={({ caseCode }) => {
            setReportModalOpen(false);
            showToast(
              `Report ${caseCode} submitted! It is pending moderator verification before public publication.`
            );
          }}
        />
      )}

      {/* ACCOUNT & MY REPORTS DRAWER */}
      {accountDrawerOpen && (
        <AccountDrawer
          user={user}
          onAuthChange={setUser}
          onClose={() => setAccountDrawerOpen(false)}
          onFocusReport={(r) => {
            setAccountDrawerOpen(false);
            setFlyToTarget({
              lat: r.exactLat ?? r.lat,
              lng: r.exactLng ?? r.lng,
              zoom: 14.5,
              nonce: Date.now(),
            });
          }}
        />
      )}

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed left-1/2 top-5 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          {toastMessage}
        </div>
      )}
    </main>
  );
}
