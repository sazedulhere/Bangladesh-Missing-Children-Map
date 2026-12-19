"use client";

import {
  Calendar,
  CheckCircle2,
  MapPin,
  Share2,
  ShieldAlert,
  Shirt,
  User,
  X,
} from "lucide-react";
import { t } from "@/lib/i18n";
import type { Locale, PublicMissingReport } from "@/types/platform";

interface ReportDetailPanelProps {
  locale: Locale;
  report: PublicMissingReport;
  onClose: () => void;
  onFocusLocation: (lat: number, lng: number) => void;
}

export function ReportDetailPanel({
  locale,
  report,
  onClose,
  onFocusLocation,
}: ReportDetailPanelProps) {
  const msg = t(locale);
  const isFound = report.status === "FOUND";

  const areaBreadcrumb = [
    report.villageName,
    locale === "bn" ? report.union?.nameBn : report.union?.nameEn,
    locale === "bn" ? report.upazila.nameBn : report.upazila.nameEn,
    locale === "bn" ? report.district.nameBn : report.district.nameEn,
    locale === "bn" ? report.division.nameBn : report.division.nameEn,
  ]
    .filter(Boolean)
    .join(", ");

  async function handleShare() {
    const shareText = `${report.childName ?? msg.unknownName} (${report.caseCode}) - ${report.lastSeenLandmark}, ${areaBreadcrumb}`;
    const shareUrl = `${window.location.origin}/?case=${encodeURIComponent(report.id)}`;
    if (navigator.share) {
      await navigator.share({ title: msg.brandTitle, text: shareText, url: shareUrl }).catch(() => {});
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`).catch(() => {});
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Header */}
      <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono-code rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
              {report.caseCode}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isFound
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-1 ring-red-200"
              }`}
            >
              {isFound ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <ShieldAlert className="h-3 w-3" />
              )}
              {isFound ? msg.statusFound : msg.statusMissing}
            </span>
          </div>
          <h2 className="mt-1.5 text-lg font-bold text-slate-900">
            {report.childName || msg.unknownName}
            {report.approxAge !== null ? (
              <span className="ml-2 text-sm font-semibold text-slate-500">
                ({report.approxAge} {msg.yearsOld})
              </span>
            ) : null}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-5 thin-scroll">
        {/* Child Photograph */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {report.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={report.photoUrl}
              alt={report.childName ?? "Missing child"}
              className="h-60 w-full object-cover"
            />
          ) : (
            <div className="flex h-44 flex-col items-center justify-center gap-2 text-slate-400">
              <User className="h-12 w-12 stroke-1" />
              <span className="text-xs font-medium">No photograph provided</span>
            </div>
          )}
        </div>

        {/* Location & Date */}
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs">
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            <div>
              <p className="font-semibold text-slate-900">
                {report.lastSeenLandmark}
              </p>
              <p className="mt-0.5 text-slate-600">{areaBreadcrumb}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Calendar className="h-4 w-4 shrink-0 text-slate-500" />
            <span className="text-slate-700">
              <strong>{msg.lastSeen}:</strong>{" "}
              {new Date(report.lastSeenAt).toLocaleString()}
            </span>
          </div>
        </div>

        {/* Descriptions */}
        <div className="space-y-3 text-sm">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {msg.physicalDesc}
            </h3>
            <p className="mt-1 leading-relaxed text-slate-800">
              {report.physicalDescription}
            </p>
          </div>
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Shirt className="h-3.5 w-3.5" />
              {msg.clothingDesc}
            </h3>
            <p className="mt-1 leading-relaxed text-slate-800">
              {report.clothingDescription}
            </p>
          </div>
          {report.additionalNotes && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Additional Information
              </h3>
              <p className="mt-1 leading-relaxed text-slate-700">
                {report.additionalNotes}
              </p>
            </div>
          )}
        </div>

        {/* Child Privacy & Verification Notice */}
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs leading-relaxed text-teal-900">
          {msg.privacyNotice} If you have sighted this child, contact local police (999) or Child Helpline (1098) quoting case{" "}
          <strong className="font-mono-code">{report.caseCode}</strong>.
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center gap-2 border-t border-slate-100 p-4">
        <button
          type="button"
          onClick={() => onFocusLocation(report.lat, report.lng)}
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Center on Map
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-800"
        >
          <Share2 className="h-3.5 w-3.5" />
          Share Alert
        </button>
      </div>
    </div>
  );
}
