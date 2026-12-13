import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import { useAppTRPC } from "@m5kdev/frontend/modules/app/hooks/useAppTrpc";
import { useAuthClient } from "@m5kdev/frontend/modules/auth/hooks/useAuthClient";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { type UseQueryResult, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";

interface OrganizationSignupState {
  readonly options: UseQueryResult<
    inferRouterOutputs<BackendTRPCRouter>["auth"]["getOrganizationSignupOptions"],
    unknown
  >;
  readonly verified: boolean;
  readonly actionError: boolean;
  readonly isPending: boolean;
  readonly selectOrganization: (organizationId: string) => Promise<void>;
  readonly createOrganization: (name: string) => Promise<void>;
  readonly signOut: ReturnType<typeof useSession>["signOut"];
}

export function useOrganizationSignup(): OrganizationSignupState {
  const trpc = useAppTRPC<BackendTRPCRouter>();
  const authClient = useAuthClient();
  const { data: session, registerSession, signOut } = useSession();
  const queryClient = useQueryClient();
  const verified = session?.user.emailVerified === true;
  const options = useQuery(
    trpc.auth.getOrganizationSignupOptions.queryOptions(undefined, {
      enabled: verified,
      staleTime: 0,
    })
  );
  const create = useMutation(trpc.auth.createSignupOrganization.mutationOptions());
  const [isPending, setIsPending] = useState(false);
  const [actionError, setActionError] = useState(false);

  async function activate(organizationId: string): Promise<void> {
    const result = await authClient.organization.setActive({ organizationId });
    if (result.error) throw new Error(result.error.message ?? "Unable to activate Organization");
    await registerSession(undefined, { disableCookieCache: true });
    await queryClient.invalidateQueries(trpc.auth.listUserOrganizations.queryFilter());
  }

  async function runAction(action: () => Promise<void>): Promise<void> {
    setActionError(false);
    setIsPending(true);
    try {
      await action();
    } catch {
      setActionError(true);
    } finally {
      setIsPending(false);
    }
  }

  async function createOrganization(name: string): Promise<void> {
    await runAction(async () => {
      const organization = await create.mutateAsync({ name });
      await activate(organization.id);
    });
  }

  return {
    options,
    verified,
    actionError,
    selectOrganization: (organizationId: string): Promise<void> =>
      runAction(() => activate(organizationId)),
    createOrganization,
    signOut,
    isPending,
  };
}
