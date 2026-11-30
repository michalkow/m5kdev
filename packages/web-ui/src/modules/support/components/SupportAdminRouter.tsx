import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { Navigate, Route } from "react-router";
import { SupportPanel } from "./SupportPanel";

function SupportAdminPage({ source }: { source: string }) {
  const session = useSession();
  if (session.isLoading) return null;
  return session.data?.user.role === "admin" ? (
    <SupportPanel admin source={source} />
  ) : (
    <Navigate to="/" replace />
  );
}
export function SupportAdminRouter({ source = "web" }: { source?: string } = {}) {
  return <Route path="/admin/support" element={<SupportAdminPage source={source} />} />;
}
