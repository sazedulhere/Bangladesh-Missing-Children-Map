"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Compass,
  Filter,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import type {
  GeoUnitOption,
  Locale,
  PlaceOption,
  ResolvedMapLocation,
  SearchLocationResult,
} from "@/types/platform";

interface SearchNavigatorProps {
  locale: Locale;
  divisions: GeoUnitOption[];
  districts: GeoUnitOption[];
  upazilas: GeoUnitOption[];
  unions: GeoUnitOption[];
  places: PlaceOption[];
  selectedDivisionId: number | null;
  selectedDistrictId: number | null;
  selectedUpazilaId: number | null;
  selectedUnionId: number | null;
  statusFilter: "ALL_PUBLIC" | "APPROVED" | "FOUND";
  genderFilter: string;
  reportCount: number;
  onSelectDivision: (node: GeoUnitOption | null) => void;
  onSelectDistrict: (node: GeoUnitOption | null) => void;
  onSelectUpazila: (node: GeoUnitOption | null) => void;
  onSelectUnion: (node: GeoUnitOption | null) => void;
  onSelectPlace: (place: PlaceOption) => void;
  onSelectSearchResult: (item: SearchLocationResult) => void;
  onSelectCoordinateResult: (resolved: ResolvedMapLocation) => void;
  onStatusFilterChange: (status: "ALL_PUBLIC" | "APPROVED" | "FOUND") => void;
  onGenderFilterChange: (gender: string) => void;
  onResetAll: () => void;
}

const LEVEL_BADGES: Record<string, { en: string; bn: string; cls: string }> = {
  division: { en: "Division", bn: "বিভাগ", cls: "bg-teal-50 text-teal-700 border-teal-200" },
  district: { en: "District", bn: "জেলা", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  upazila: { en: "Upazila", bn: "উপজেলা", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  union: { en: "Union", bn: "ইউনিয়ন", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  place: { en: "Area / Place", bn: "এলাকা / স্থান", cls: "bg-amber-50 text-amber-800 border-amber-200" },
};

export function SearchNavigator({
  locale,
  divisions,
  districts,
  upazilas,
  unions,
  places,
  selectedDivisionId,
  selectedDistrictId,
  selectedUpazilaId,
  selectedUnionId,
  statusFilter,
  genderFilter,
  reportCount,
  onSelectDivision,
  onSelectDistrict,
  onSelectUpazila,
  onSelectUnion,
  onSelectPlace,
  onSelectSearchResult,
  onSelectCoordinateResult,
  onStatusFilterChange,
  onGenderFilterChange,
  onResetAll,
}: SearchNavigatorProps) {
  const msg = t(locale);
  const [queryText, setQueryText] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchLocationResult[]>([]);
  const [coordMatch, setCoordMatch] = useState<ResolvedMapLocation | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = queryText.trim();
    if (!trimmed) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/locations/search?q=${encodeURIComponent(trimmed)}&limit=15`
        );
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            coordinateMatch: ResolvedMapLocation | null;
            results: SearchLocationResult[];
          };
          setCoordMatch(data.coordinateMatch);
          setResults(data.results);
          setDropdownOpen(true);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [queryText]);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Instant Bilingual + Coordinate Search */}
      <div ref={wrapperRef} className="relative">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => {
              const val = e.target.value;
              setQueryText(val);
              if (!val.trim()) {
                setResults([]);
                setCoordMatch(null);
                setSearching(false);
                setDropdownOpen(false);
              }
            }}
            onFocus={() => {
              if (results.length > 0 || coordMatch) setDropdownOpen(true);
            }}
            placeholder={msg.searchPlaceholder}
            aria-label={msg.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 shadow-xs outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
          />
          {searching ? (
            <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-teal-600" />
          ) : queryText ? (
            <button
              type="button"
              onClick={() => {
                setQueryText("");
                setResults([]);
                setCoordMatch(null);
                setDropdownOpen(false);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Instant Results Dropdown */}
        {dropdownOpen && (coordMatch || results.length > 0 || (!searching && queryText.trim().length > 1)) && (
          <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl thin-scroll">
            {coordMatch && (
              <button
                type="button"
                onClick={() => {
                  onSelectCoordinateResult(coordMatch);
                  setDropdownOpen(false);
                }}
                className="flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left transition hover:bg-teal-50"
              >
                <Compass className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-code text-xs font-semibold text-teal-700">
                      {coordMatch.lat.toFixed(4)}, {coordMatch.lng.toFixed(4)}
                    </span>
                    <span className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                      GPS / Coords
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-600">
                    {locale === "bn" ? coordMatch.formattedBn : coordMatch.formattedEn}
                  </p>
                </div>
              </button>
            )}

            {results.map((item) => {
              const badge = LEVEL_BADGES[item.level] ?? LEVEL_BADGES.place!;
              return (
                <button
                  key={`${item.level}-${item.id}`}
                  type="button"
                  onClick={() => {
                    onSelectSearchResult(item);
                    setQueryText(
                      locale === "bn" && item.nameBn ? item.nameBn : item.nameEn
                    );
                    setDropdownOpen(false);
                  }}
                  className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition hover:bg-slate-50"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {locale === "bn" && item.nameBn ? item.nameBn : item.nameEn}
                        {item.nameBn && locale === "en" ? (
                          <span className="ml-1.5 text-xs font-normal text-slate-500">
                            ({item.nameBn})
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                      >
                        {locale === "bn" ? badge.bn : badge.en}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-500">
                      {locale === "bn" ? item.hierarchyBn : item.hierarchyEn}
                    </p>
                  </div>
                </button>
              );
            })}

            {!coordMatch && results.length === 0 && !searching && (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                No matching Bangladesh division, district, upazila, union, or village found.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Administrative Hierarchy Drill-Down */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {msg.exploreHierarchy}
          </span>
          {(selectedDivisionId || statusFilter !== "ALL_PUBLIC" || genderFilter) && (
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2">
          {/* Division */}
          <select
            aria-label={msg.division}
            value={selectedDivisionId ?? ""}
            onChange={(e) => {
              const id = Number(e.target.value);
              onSelectDivision(divisions.find((d) => d.id === id) ?? null);
            }}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
          >
            <option value="">
              {msg.division}: {msg.allOfBangladesh}
            </option>
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {locale === "bn" ? `${d.nameBn} (${d.nameEn})` : `${d.nameEn} — ${d.nameBn}`}
              </option>
            ))}
          </select>

          {/* District */}
          {selectedDivisionId && (
            <select
              aria-label={msg.district}
              value={selectedDistrictId ?? ""}
              onChange={(e) => {
                const id = Number(e.target.value);
                onSelectDistrict(districts.find((d) => d.id === id) ?? null);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
            >
              <option value="">
                {msg.district}: {msg.selectOption}
              </option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {locale === "bn" ? `${d.nameBn} (${d.nameEn})` : `${d.nameEn} — ${d.nameBn}`}
                </option>
              ))}
            </select>
          )}

          {/* Upazila */}
          {selectedDistrictId && (
            <select
              aria-label={msg.upazila}
              value={selectedUpazilaId ?? ""}
              onChange={(e) => {
                const id = Number(e.target.value);
                onSelectUpazila(upazilas.find((u) => u.id === id) ?? null);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
            >
              <option value="">
                {msg.upazila}: {msg.selectOption}
              </option>
              {upazilas.map((u) => (
                <option key={u.id} value={u.id}>
                  {locale === "bn" ? `${u.nameBn} (${u.nameEn})` : `${u.nameEn} — ${u.nameBn}`}
                </option>
              ))}
            </select>
          )}

          {/* Union */}
          {selectedUpazilaId && unions.length > 0 && (
            <select
              aria-label={msg.union}
              value={selectedUnionId ?? ""}
              onChange={(e) => {
                const id = Number(e.target.value);
                onSelectUnion(unions.find((un) => un.id === id) ?? null);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 outline-none focus:border-teal-600"
            >
              <option value="">
                {msg.union}: {msg.selectOption}
              </option>
              {unions.map((un) => (
                <option key={un.id} value={un.id}>
                  {locale === "bn" ? `${un.nameBn} (${un.nameEn})` : `${un.nameEn} — ${un.nameBn}`}
                </option>
              ))}
            </select>
          )}

          {/* Village / Landmark list */}
          {(selectedUnionId || selectedUpazilaId) && places.length > 0 && (
            <div className="mt-1">
              <p className="mb-1 text-[11px] font-semibold text-slate-500">
                {msg.village} ({places.length})
              </p>
              <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto thin-scroll">
                {places.slice(0, 40).map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onSelectPlace(pl)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-500 hover:text-teal-700"
                  >
                    <ChevronRight className="h-3 w-3 text-teal-600" />
                    {locale === "bn" && pl.nameBn ? pl.nameBn : pl.nameEn}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Missing Child Filters */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
            <Filter className="h-3.5 w-3.5 text-teal-600" />
            {msg.filterByStatus}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
            {reportCount} {locale === "bn" ? "টি রিপোর্ট" : "reports"}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { key: "ALL_PUBLIC", label: msg.allPublic },
              { key: "APPROVED", label: msg.activeReports },
              { key: "FOUND", label: msg.foundReports },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => onStatusFilterChange(tab.key)}
              className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                statusFilter === tab.key
                  ? "bg-teal-700 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mt-2 flex items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500">
            {msg.filterByGender}:
          </span>
          <select
            aria-label={msg.filterByGender}
            value={genderFilter}
            onChange={(e) => onGenderFilterChange(e.target.value)}
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 outline-none focus:border-teal-600"
          >
            <option value="">All</option>
            <option value="MALE">Male / ছেলে</option>
            <option value="FEMALE">Female / মেয়ে</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
      </div>
    </div>
  );
}
