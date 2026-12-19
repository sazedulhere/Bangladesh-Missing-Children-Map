import { listDivisions } from "@/server/geo/hierarchy";
import { listPublicReports } from "@/server/reports/service";
import { getCurrentUser } from "@/server/auth/session";
import { MapPlatform } from "@/components/platform/MapPlatform";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [divisions, reportsData, user] = await Promise.all([
    listDivisions().catch(() => []),
    listPublicReports({ limit: 200 }).catch(() => ({
      items: [],
      total: 0,
      page: 1,
      limit: 200,
    })),
    getCurrentUser().catch(() => null),
  ]);

  return (
    <MapPlatform
      initialDivisions={divisions}
      initialReports={reportsData.items}
      initialUser={user}
    />
  );
}
