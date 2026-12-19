import { getCurrentUser } from "@/server/auth/session";
import { AdminMapWorkspace } from "@/components/admin/AdminMapWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser().catch(() => null);
  return <AdminMapWorkspace initialUser={user} />;
}
