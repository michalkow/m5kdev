import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { useProtectedRoute } from "../hooks/useProtectedRoute";
import { AuthOrganizationRequired } from "./AuthOrganizationRequired";

interface ProtectedRoutesProps {
  children: React.ReactNode;
}

export function AuthUtilityProtectedRoutes({ children }: ProtectedRoutesProps) {
  const hasSession = useProtectedRoute();
  const { data: session } = useSession();

  if (!hasSession) {
    return null;
  }

  // Platform administration is independent of Organization membership.
  if (session?.user.role === "admin" && !session.session.impersonatedBy) return <>{children}</>;
  return <AuthOrganizationRequired>{children}</AuthOrganizationRequired>;
}
