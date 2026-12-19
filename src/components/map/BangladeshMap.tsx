"use client";

import { useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapGeoJSONFeature,
  type MapLayerMouseEvent,
  type MapMouseEvent,
} from "maplibre-gl";
import type {
  AdminBoundaryMode,
  Locale,
  MapBasemap,
  OwnerOrAdminReport,
  PublicMissingReport,
} from "@/types/platform";

export type MapReportItem = PublicMissingReport | OwnerOrAdminReport;

interface BangladeshMapProps {
  locale: Locale;
  basemap: MapBasemap;
  boundaryMode: AdminBoundaryMode;
  reports: MapReportItem[];
  selectedReportId: string | null;
  selectedPoint: { lat: number; lng: number } | null;
  highlightedBoundary: GeoJSON.Feature | null;
  flyToTarget: {
    lat?: number;
    lng?: number;
    zoom?: number;
    bbox?: [number, number, number, number] | null;
    nonce: number;
  } | null;
  adminMode?: boolean;
  onSelectReport: (reportId: string) => void;
  onSelectMapPoint: (lat: number, lng: number) => void;
}

const BD_CENTER: [number, number] = [90.3563, 23.685];
const BD_MAX_BOUNDS: [[number, number], [number, number]] = [
  [86.2, 19.3],
  [94.4, 27.6],
];

function getBasemapTiles(basemap: MapBasemap): string[] {
  if (basemap === "satellite") {
    return [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    ];
  }
  if (basemap === "clean") {
    return [
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    ];
  }
  return ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"];
}

function reportsToGeoJson(
  reports: MapReportItem[],
  adminMode: boolean
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: reports.map((r) => {
      const lat =
        adminMode && "exactLat" in r && typeof r.exactLat === "number"
          ? r.exactLat
          : r.lat;
      const lng =
        adminMode && "exactLng" in r && typeof r.exactLng === "number"
          ? r.exactLng
          : r.lng;
      return {
        type: "Feature",
        id: r.id,
        geometry: {
          type: "Point",
          coordinates: [lng, lat],
        },
        properties: {
          id: r.id,
          caseCode: r.caseCode,
          status: r.status,
          childName: r.childName ?? "",
          approxAge: r.approxAge ?? -1,
        },
      };
    }),
  };
}

export function BangladeshMap({
  locale,
  basemap,
  boundaryMode,
  reports,
  selectedReportId,
  selectedPoint,
  highlightedBoundary,
  flyToTarget,
  adminMode = false,
  onSelectReport,
  onSelectMapPoint,
}: BangladeshMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pinMarkerRef = useRef<Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [hoveredArea, setHoveredArea] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(6.7);

  const onSelectReportRef = useRef(onSelectReport);
  const onSelectMapPointRef = useRef(onSelectMapPoint);
  const localeRef = useRef(locale);

  useEffect(() => {
    onSelectReportRef.current = onSelectReport;
    onSelectMapPointRef.current = onSelectMapPoint;
    localeRef.current = locale;
  }, [onSelectReport, onSelectMapPoint, locale]);

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const origin = window.location.origin;
    setWorkerUrl(`${origin}/maplibre-gl-worker.mjs`);

    const map = new MapLibreMap({
      container: containerRef.current,
      center: BD_CENTER,
      zoom: 6.7,
      minZoom: 5.5,
      maxZoom: 18,
      maxBounds: BD_MAX_BOUNDS,
      attributionControl: false,
      style: {
        version: 8,
        glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
        sources: {
          "basemap-standard": {
            type: "raster",
            tiles: getBasemapTiles("standard"),
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
          "basemap-clean": {
            type: "raster",
            tiles: getBasemapTiles("clean"),
            tileSize: 256,
          },
          "basemap-satellite": {
            type: "raster",
            tiles: getBasemapTiles("satellite"),
            tileSize: 256,
          },
          "mvt-divisions": {
            type: "vector",
            tiles: [`${origin}/api/tiles/admin/division/{z}/{x}/{y}.mvt`],
            minzoom: 4,
            maxzoom: 14,
          },
          "mvt-districts": {
            type: "vector",
            tiles: [`${origin}/api/tiles/admin/district/{z}/{x}/{y}.mvt`],
            minzoom: 6,
            maxzoom: 15,
          },
          "mvt-upazilas": {
            type: "vector",
            tiles: [`${origin}/api/tiles/admin/upazila/{z}/{x}/{y}.mvt`],
            minzoom: 8,
            maxzoom: 16,
          },
          "mvt-unions": {
            type: "vector",
            tiles: [`${origin}/api/tiles/admin/union/{z}/{x}/{y}.mvt`],
            minzoom: 10,
            maxzoom: 18,
          },
          "mvt-places": {
            type: "vector",
            tiles: [`${origin}/api/tiles/admin/place/{z}/{x}/{y}.mvt`],
            minzoom: 11,
            maxzoom: 18,
          },
          "highlighted-boundary": {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          },
          "missing-reports": {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
            cluster: true,
            clusterMaxZoom: 12,
            clusterRadius: 48,
          },
        },
        layers: [
          {
            id: "layer-basemap-standard",
            type: "raster",
            source: "basemap-standard",
            layout: { visibility: "visible" },
          },
          {
            id: "layer-basemap-clean",
            type: "raster",
            source: "basemap-clean",
            layout: { visibility: "none" },
          },
          {
            id: "layer-basemap-satellite",
            type: "raster",
            source: "basemap-satellite",
            layout: { visibility: "none" },
          },
          // Divisions
          {
            id: "admin-divisions-fill",
            type: "fill",
            source: "mvt-divisions",
            "source-layer": "admin_divisions",
            paint: {
              "fill-color": "#0f766e",
              "fill-opacity": 0.04,
            },
          },
          {
            id: "admin-divisions-line",
            type: "line",
            source: "mvt-divisions",
            "source-layer": "admin_divisions",
            paint: {
              "line-color": "#0f766e",
              "line-width": 1.6,
              "line-opacity": 0.65,
            },
          },
          // Districts
          {
            id: "admin-districts-fill",
            type: "fill",
            source: "mvt-districts",
            "source-layer": "admin_districts",
            paint: {
              "fill-color": "#0284c7",
              "fill-opacity": 0.03,
            },
          },
          {
            id: "admin-districts-line",
            type: "line",
            source: "mvt-districts",
            "source-layer": "admin_districts",
            paint: {
              "line-color": "#0369a1",
              "line-width": 1.2,
              "line-opacity": 0.55,
            },
          },
          // Upazilas
          {
            id: "admin-upazilas-fill",
            type: "fill",
            source: "mvt-upazilas",
            "source-layer": "admin_upazilas",
            paint: {
              "fill-color": "#0f766e",
              "fill-opacity": 0.02,
            },
          },
          {
            id: "admin-upazilas-line",
            type: "line",
            source: "mvt-upazilas",
            "source-layer": "admin_upazilas",
            paint: {
              "line-color": "#0f766e",
              "line-width": 0.9,
              "line-dasharray": [3, 2],
              "line-opacity": 0.55,
            },
          },
          // Unions
          {
            id: "admin-unions-fill",
            type: "fill",
            source: "mvt-unions",
            "source-layer": "admin_unions",
            paint: {
              "fill-color": "#6366f1",
              "fill-opacity": 0.02,
            },
          },
          {
            id: "admin-unions-line",
            type: "line",
            source: "mvt-unions",
            "source-layer": "admin_unions",
            paint: {
              "line-color": "#4f46e5",
              "line-width": 0.85,
              "line-dasharray": [2, 2],
              "line-opacity": 0.5,
            },
          },
          // Villages / Places / Roads
          {
            id: "geo-places-roads",
            type: "line",
            source: "mvt-places",
            "source-layer": "geo_places",
            filter: ["==", ["get", "feature_type"], "ROAD"],
            paint: {
              "line-color": "#f59e0b",
              "line-width": 1.4,
              "line-opacity": 0.5,
            },
          },
          {
            id: "geo-places-points",
            type: "circle",
            source: "mvt-places",
            "source-layer": "geo_places",
            filter: ["!=", ["get", "feature_type"], "ROAD"],
            minzoom: 12,
            paint: {
              "circle-radius": 3.5,
              "circle-color": [
                "match",
                ["get", "feature_type"],
                "LANDMARK",
                "#0284c7",
                "POST_OFFICE",
                "#7c3aed",
                "#0f766e",
              ],
              "circle-stroke-width": 1,
              "circle-stroke-color": "#ffffff",
              "circle-opacity": 0.85,
            },
          },
          // Highlighted selected boundary
          {
            id: "highlighted-boundary-fill",
            type: "fill",
            source: "highlighted-boundary",
            paint: {
              "fill-color": "#0f766e",
              "fill-opacity": 0.16,
            },
          },
          {
            id: "highlighted-boundary-line",
            type: "line",
            source: "highlighted-boundary",
            paint: {
              "line-color": "#0f766e",
              "line-width": 3,
            },
          },
          // Missing reports clusters
          {
            id: "report-clusters",
            type: "circle",
            source: "missing-reports",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#dc2626",
                10,
                "#b91c1c",
                30,
                "#991b1b",
              ],
              "circle-radius": [
                "step",
                ["get", "point_count"],
                18,
                10,
                23,
                30,
                28,
              ],
              "circle-stroke-width": 3,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "report-cluster-count",
            type: "symbol",
            source: "missing-reports",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 12,
            },
            paint: {
              "text-color": "#ffffff",
            },
          },
          // Unclustered report markers
          {
            id: "report-unclustered-halo",
            type: "circle",
            source: "missing-reports",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-radius": 15,
              "circle-color": [
                "match",
                ["get", "status"],
                "FOUND",
                "rgba(5, 150, 105, 0.22)",
                "PENDING_REVIEW",
                "rgba(217, 119, 6, 0.26)",
                "REJECTED",
                "rgba(100, 116, 139, 0.22)",
                "rgba(220, 38, 38, 0.25)",
              ],
            },
          },
          {
            id: "report-unclustered-point",
            type: "circle",
            source: "missing-reports",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-radius": 8.5,
              "circle-color": [
                "match",
                ["get", "status"],
                "FOUND",
                "#059669",
                "PENDING_REVIEW",
                "#d97706",
                "REJECTED",
                "#64748b",
                "#dc2626",
              ],
              "circle-stroke-width": 2.5,
              "circle-stroke-color": "#ffffff",
            },
          },
        ],
      },
    });

    map.addControl(
      new NavigationControl({ visualizePitch: false }),
      "bottom-right"
    );
    map.addControl(
      new AttributionControl({ compact: true }),
      "bottom-left"
    );

    map.on("load", () => {
      setMapReady(true);
    });

    map.on("zoom", () => {
      setZoomLevel(Number(map.getZoom().toFixed(2)));
    });

    // Cluster click -> expand
    map.on("click", "report-clusters", async (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0] as MapGeoJSONFeature | undefined;
      if (!feature) return;
      const clusterId = feature.properties?.cluster_id as number | undefined;
      const src = map.getSource("missing-reports") as GeoJSONSource | undefined;
      if (clusterId === undefined || !src) return;
      try {
        const zoom = await src.getClusterExpansionZoom(clusterId);
        const coords = (feature.geometry as GeoJSON.Point).coordinates as [number, number];
        map.easeTo({ center: coords, zoom });
      } catch {
        // ignore cluster expansion race
      }
    });

    // Single report click -> open detail panel
    map.on("click", "report-unclustered-point", (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const reportId = feature?.properties?.id;
      if (typeof reportId === "string") {
        onSelectReportRef.current(reportId);
      }
    });

    // General map click -> resolve coordinates if not clicking a report marker/cluster
    map.on("click", (e: MapMouseEvent) => {
      const hitReports = map.queryRenderedFeatures(e.point, {
        layers: ["report-unclustered-point", "report-clusters"],
      });
      if (hitReports.length > 0) return;
      onSelectMapPointRef.current(
        Number(e.lngLat.lat.toFixed(6)),
        Number(e.lngLat.lng.toFixed(6))
      );
    });

    // Hover feedback for admin boundaries and report markers
    const interactiveLayers = [
      "report-unclustered-point",
      "report-clusters",
      "admin-divisions-fill",
      "admin-districts-fill",
      "admin-upazilas-fill",
      "admin-unions-fill",
      "geo-places-points",
    ];
    map.on("mousemove", (e: MapMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: interactiveLayers,
      });
      const hitReport = features.some(
        (f: MapGeoJSONFeature) =>
          f.layer.id === "report-unclustered-point" ||
          f.layer.id === "report-clusters"
      );
      map.getCanvas().style.cursor = hitReport ? "pointer" : "crosshair";

      const areaFeature = features.find((f: MapGeoJSONFeature) => f.properties?.name_en);
      if (areaFeature) {
        const label =
          localeRef.current === "bn" && areaFeature.properties?.name_bn
            ? String(areaFeature.properties.name_bn)
            : String(areaFeature.properties.name_en);
        setHoveredArea(label);
      } else {
        setHoveredArea(null);
      }
    });

    mapRef.current = map;

    return () => {
      pinMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update basemap visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const layers: Array<{ id: string; key: MapBasemap }> = [
      { id: "layer-basemap-standard", key: "standard" },
      { id: "layer-basemap-clean", key: "clean" },
      { id: "layer-basemap-satellite", key: "satellite" },
    ];
    for (const l of layers) {
      if (map.getLayer(l.id)) {
        map.setLayoutProperty(
          l.id,
          "visibility",
          l.key === basemap ? "visible" : "none"
        );
      }
    }
  }, [basemap, mapReady]);

  // Update administrative boundary layer visibility by mode & zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const showDiv =
      boundaryMode === "division" ||
      (boundaryMode === "auto" && zoomLevel < 8.4);
    const showDist =
      boundaryMode === "district" ||
      (boundaryMode === "auto" && zoomLevel >= 7.6 && zoomLevel < 10.6);
    const showUpa =
      boundaryMode === "upazila" ||
      (boundaryMode === "auto" && zoomLevel >= 9.8 && zoomLevel < 12.6);
    const showUnion =
      boundaryMode === "union" ||
      (boundaryMode === "auto" && zoomLevel >= 11.8);

    const toggles: Array<[string, boolean]> = [
      ["admin-divisions-fill", showDiv],
      ["admin-divisions-line", showDiv],
      ["admin-districts-fill", showDist],
      ["admin-districts-line", showDist],
      ["admin-upazilas-fill", showUpa],
      ["admin-upazilas-line", showUpa],
      ["admin-unions-fill", showUnion],
      ["admin-unions-line", showUnion],
    ];

    for (const [layerId, visible] of toggles) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          visible ? "visible" : "none"
        );
      }
    }
  }, [boundaryMode, zoomLevel, mapReady]);

  // Sync reports GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("missing-reports") as GeoJSONSource | undefined;
    if (src) {
      src.setData(reportsToGeoJson(reports, adminMode));
    }
  }, [reports, adminMode, mapReady]);

  // Sync selected report highlight ring
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer("report-unclustered-point")) return;
    map.setPaintProperty("report-unclustered-point", "circle-radius", [
      "case",
      ["==", ["get", "id"], selectedReportId ?? ""],
      12,
      8.5,
    ]);
  }, [selectedReportId, mapReady]);

  // Sync highlighted administrative boundary
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("highlighted-boundary") as GeoJSONSource | undefined;
    if (src) {
      src.setData(
        highlightedBoundary
          ? { type: "FeatureCollection", features: [highlightedBoundary] }
          : { type: "FeatureCollection", features: [] }
      );
    }
  }, [highlightedBoundary, mapReady]);

  // Sync selected map pin marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!selectedPoint) {
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      return;
    }

    if (!pinMarkerRef.current) {
      const el = document.createElement("div");
      el.className = "flex items-center justify-center";
      el.innerHTML = `<div style="width:22px;height:22px;border-radius:9999px;background:#0f766e;border:3px solid #ffffff;box-shadow:0 6px 16px rgba(15,23,42,0.35);"></div>`;
      pinMarkerRef.current = new Marker({ element: el })
        .setLngLat([selectedPoint.lng, selectedPoint.lat])
        .addTo(map);
    } else {
      pinMarkerRef.current.setLngLat([selectedPoint.lng, selectedPoint.lat]);
    }
  }, [selectedPoint, mapReady]);

  // Handle fly-to / fit-bounds commands
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !flyToTarget) return;

    if (
      flyToTarget.bbox &&
      flyToTarget.bbox.length === 4 &&
      flyToTarget.bbox.every(Number.isFinite)
    ) {
      const [minX, minY, maxX, maxY] = flyToTarget.bbox;
      map.fitBounds(
        [
          [minX, minY],
          [maxX, maxY],
        ],
        { padding: { top: 80, bottom: 90, left: 410, right: 60 }, duration: 900, maxZoom: 15 }
      );
    } else if (
      typeof flyToTarget.lat === "number" &&
      typeof flyToTarget.lng === "number"
    ) {
      map.flyTo({
        center: [flyToTarget.lng, flyToTarget.lat],
        zoom: flyToTarget.zoom ?? Math.max(map.getZoom(), 13),
        duration: 850,
      });
    }
  }, [flyToTarget, mapReady]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      {hoveredArea && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-slate-900/85 px-3 py-1 text-xs font-medium text-white shadow-md backdrop-blur">
          {hoveredArea}
        </div>
      )}
    </div>
  );
}
