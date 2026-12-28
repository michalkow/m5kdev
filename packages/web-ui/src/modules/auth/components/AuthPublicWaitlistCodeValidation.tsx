import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import { useAppTRPC } from "@m5kdev/frontend/modules/app/hooks/useAppTrpc";
import { useQuery } from "@tanstack/react-query";
import { WaitlistCodeStatus } from "../internal/WaitlistCodeStatus";

interface AuthPublicWaitlistCodeValidationProps {
  code: string;
  experienceFlow?: string | null;
}

export function AuthPublicWaitlistCodeValidation({
  code,
  experienceFlow,
}: AuthPublicWaitlistCodeValidationProps) {
  const trpc = useAppTRPC<BackendTRPCRouter>();
  const { data, isLoading, error } = useQuery(
    trpc.auth.validateWaitlistCode.queryOptions({
      code,
      experienceFlow: experienceFlow ?? undefined,
    })
  );
  return <WaitlistCodeStatus status={data?.status} isLoading={isLoading} error={error} />;
}
