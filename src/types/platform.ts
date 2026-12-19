export type Locale = "en" | "bn";

export type MapBasemap = "standard" | "clean" | "satellite";

export type AdminBoundaryMode =
  | "auto"
  | "division"
  | "district"
  | "upazila"
  | "union"
  | "off";

export interface GeoUnitOption {
  id: number;
  bbsCode: string;
  nameEn: string;
  nameBn: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number] | null;
}

export interface PlaceOption {
  id: number;
  featureType: string;
  nameEn: string;
  nameBn: string | null;
  lat: number;
  lng: number;
}

export interface ResolvedMapLocation {
  lat: number;
  lng: number;
  division: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  district: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  upazila: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  union: { id: number; nameEn: string; nameBn: string; bbsCode: string } | null;
  nearestPlace: {
    id: number;
    nameEn: string;
    nameBn: string | null;
    featureType: string;
    distanceMeters: number;
  } | null;
  formattedEn: string;
  formattedBn: string;
}

export interface SearchLocationResult {
  id: number;
  level: "division" | "district" | "upazila" | "union" | "place";
  featureType?: string;
  nameEn: string;
  nameBn: string | null;
  hierarchyEn: string;
  hierarchyBn: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number];
}

export interface PublicMissingReport {
  id: string;
  caseCode: string;
  status: "APPROVED" | "FOUND";
  childName: string | null;
  approxAge: number | null;
  gender: "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
  physicalDescription: string;
  clothingDescription: string;
  lastSeenAt: string;
  lastSeenLandmark: string;
  additionalNotes: string | null;
  lat: number;
  lng: number;
  division: { id: number; nameEn: string; nameBn: string };
  district: { id: number; nameEn: string; nameBn: string };
  upazila: { id: number; nameEn: string; nameBn: string };
  union: { id: number; nameEn: string; nameBn: string } | null;
  villageName: string | null;
  photoUrl: string | null;
  thumbUrl: string | null;
  createdAt: string;
}

export interface OwnerOrAdminReport extends Omit<PublicMissingReport, "status"> {
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "FOUND" | "ARCHIVED";
  isPubliclyVisible: boolean;
  exactLat: number;
  exactLng: number;
  reporterId: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
  privateContact: {
    reporterContactName: string;
    reporterPhonePrimary: string;
    reporterPhoneSecondary: string | null;
    reporterEmail: string | null;
    exactResidentialAddress: string | null;
    relationshipToChild: string;
    moderationInternalNote: string | null;
  } | null;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: "USER" | "MODERATOR" | "ADMIN";
  emailVerified: boolean;
  phoneVerified: boolean;
  isVerified: boolean;
}
