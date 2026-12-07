import {
  Button,
  Dropdown,
  Input,
  Label,
  ListBox,
  Modal,
  Select,
  Spinner,
  Tooltip,
} from "@heroui/react";
import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import {
  ADMIN_CREATE_VERIFIED_USER_HEADER,
  ADMIN_CREATE_VERIFIED_USER_HEADER_VALUE,
  USER_LOCALE_HEADER,
} from "@m5kdev/commons/modules/auth/auth.constants";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useAppRoles } from "@m5kdev/frontend/modules/app/hooks/useAppRoles";
import { useAppTRPC } from "@m5kdev/frontend/modules/app/hooks/useAppTrpc";
import { useRoleLabel } from "@m5kdev/frontend/modules/app/hooks/useRoleLabel";
import {
  invalidateListUsersQuery,
  type ListUsersQueryData,
  type ListUsersQueryInput,
  listUsersQueryOptions,
  useUpdateUser,
} from "@m5kdev/frontend/modules/auth/hooks/useAuthAdmin";
import { useAuthClient } from "@m5kdev/frontend/modules/auth/hooks/useAuthClient";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import type { Key } from "@react-types/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  CalendarClock,
  Copy,
  Info,
  Link2,
  MoreHorizontal,
  UserPlus,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { toast } from "sonner";

import { NuqsTable, type NuqsTableColumn } from "../../table/components/NuqsTable";
import useNuqsTable from "../../table/hooks/useNuqsTable";
import { AuthLocaleSelect } from "./AuthLocaleSelect";

type AdminUserRow = NonNullable<ListUsersQueryData["users"]>[number] & {
  closedAt?: Date | string | null;
};

const USER_ROLE_ADMIN = "admin";

function isUserRoleAdmin(role: string | null | undefined): boolean {
  return role === USER_ROLE_ADMIN;
}

function isClosed(user: Pick<AdminUserRow, "closedAt">): boolean {
  return user.closedAt != null;
}

function getUserRoleChangeBlockReason(input: {
  user: Pick<AdminUserRow, "id" | "role" | "banned" | "closedAt">;
  currentUserId: string | undefined;
  activeAdminCount: number;
}): string | null {
  if (input.currentUserId !== undefined && input.user.id === input.currentUserId) {
    return "You cannot change your own User Role";
  }
  if (
    isUserRoleAdmin(input.user.role) &&
    !input.user.banned &&
    !isClosed(input.user) &&
    input.activeAdminCount <= 1
  ) {
    return "Cannot demote the last Active User-role admin";
  }
  return null;
}

function throwIfAuthClientError(error: { message?: string } | null): void {
  if (error) {
    throw new Error(error.message ?? "Request failed");
  }
}

interface UserAiUsage {
  missingCost: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  cost: number | null;
}

export interface AuthAdminUserManagementProps {
  enableAccountClaimActions?: boolean;
  enableAiUsage?: boolean;
}

export function AuthAdminUserManagement({
  enableAccountClaimActions = true,
  enableAiUsage = false,
}: AuthAdminUserManagementProps) {
  const { t } = useTranslation("web-ui");
  const authClient = useAuthClient();
  const { locales } = useAppConfig();
  const { data: session } = useSession();
  const currentUserId = session?.user?.id;
  const userRoles = useAppRoles("user");
  const getUserRoleLabel = useRoleLabel("user");
  const userRoleOptions = useMemo(
    (): { value: string; label: string }[] =>
      userRoles.assignableRoles.map((role) => ({
        value: role,
        label: getUserRoleLabel(role),
      })),
    [getUserRoleLabel, userRoles.assignableRoles]
  );
  const banReasonInputId = useId();
  const customDurationId = useId();
  const nameInputId = useId();
  const emailInputId = useId();
  const passwordInputId = useId();
  const setPasswordInputId = useId();
  const roleSelectId = useId();
  const [userToClose, setUserToClose] = useState<string | null>(null);
  const [userToPurge, setUserToPurge] = useState<string | null>(null);
  const [userToBan, setUserToBan] = useState<{ id: string; name: string } | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banExpiry, setBanExpiry] = useState("never"); // "never", "1d", "7d", "30d", "custom"
  const [customBanDays, setCustomBanDays] = useState(1);
  const [isBanningUser, setIsBanningUser] = useState(false);
  const [isUnbanningUser, setIsUnbanningUser] = useState<Record<string, boolean>>({});
  const [isImpersonatingUser, setIsImpersonatingUser] = useState(false);
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [newUserData, setNewUserData] = useState({
    name: "",
    email: "",
    password: "",
    role: userRoles.defaultRole,
    locale: locales?.defaultLocale ?? "en",
  });
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [userForUsage, setUserForUsage] = useState<{ id: string; name: string } | null>(null);
  const [userForMagicLink, setUserForMagicLink] = useState<{
    id: string;
    name: string;
    email: string | null;
  } | null>(null);
  const [claimEmail, setClaimEmail] = useState("");
  const [generatedMagicLink, setGeneratedMagicLink] = useState<string | null>(null);
  const [isGeneratingMagicLink, setIsGeneratingMagicLink] = useState(false);
  const [userToSetPassword, setUserToSetPassword] = useState<{ id: string; name: string } | null>(
    null
  );
  const [newPassword, setNewPassword] = useState("");
  const [isSettingPassword, setIsSettingPassword] = useState(false);
  const [isVerifyingEmail, setIsVerifyingEmail] = useState<Record<string, boolean>>({});
  const [isSettingRole, setIsSettingRole] = useState<Record<string, boolean>>({});

  const magicLinkEmailInputId = useId();
  const generatedMagicLinkInputId = useId();

  // AI Usage query
  const trpc = useAppTRPC<BackendTRPCRouter>();
  const queryClient = useQueryClient();

  const { params: tableParams, query: listQuery } = useNuqsTable<
    ListUsersQueryInput,
    ListUsersQueryData
  >({
    getQueryOptions: listUsersQueryOptions,
    prefix: "um",
  });
  const usageQueryEnabled = enableAiUsage && !!userForUsage;
  const usageQueryOptions = enableAiUsage
    ? // @ts-expect-error optional ai router
      trpc.ai.usage.queryOptions({ subject: { kind: "user", id: userForUsage?.id ?? "" } })
    : undefined;
  const usageQuery = useQuery({
    ...(usageQueryOptions ?? {
      queryKey: [["ai", "usage"], { input: { subject: { kind: "user", id: "" } } }] as const,
      queryFn: (): Promise<UserAiUsage> =>
        Promise.resolve({
          inputTokens: null,
          outputTokens: null,
          totalTokens: null,
          cost: null,
          missingCost: 0,
        }),
    }),
    enabled: usageQueryEnabled,
  });
  const usageData = usageQuery.data as UserAiUsage | undefined;
  const isLoadingUsage = usageQuery.isLoading;

  const refetchUsage = (): void => {
    if (usageQueryOptions) {
      queryClient.invalidateQueries({ queryKey: usageQueryOptions.queryKey });
    }
  };

  const listUsers = listQuery.data;
  const users = listUsers?.users;
  const totalUsers = listUsers?.total ?? 0;
  const activeAdminCount = (users ?? []).filter(
    (user) => isUserRoleAdmin(user.role) && !user.banned && !isClosed(user)
  ).length;

  const { mutate: closeUser, isPending: isClosing } = useMutation(
    trpc.auth.adminCloseUser.mutationOptions({
      onSuccess: () => {
        toast.success("User Closed");
        void invalidateListUsersQuery(queryClient);
      },
      onError: (error) => {
        toast.error(error.message);
      },
    })
  );

  const { mutate: restoreUser, isPending: isRestoring } = useMutation(
    trpc.auth.restoreUser.mutationOptions({
      onSuccess: () => {
        toast.success("User Restored");
        void invalidateListUsersQuery(queryClient);
      },
      onError: (error) => {
        toast.error(error.message);
      },
    })
  );

  const { mutate: purgeUser, isPending: isPurging } = useMutation(
    trpc.auth.purgeUser.mutationOptions({
      onSuccess: () => {
        toast.success("User Purged");
        void invalidateListUsersQuery(queryClient);
      },
      onError: (error) => {
        toast.error(error.message);
      },
    })
  );

  const { mutate: updateUser } = useUpdateUser({
    onSuccess: () => {
      toast.success("User updated successfully");
      void invalidateListUsersQuery(queryClient);
    },
    onError: (error) => {
      toast.error(`Error updating user: ${error.message}`);
    },
  });

  const confirmClose = (userId: string) => {
    setUserToClose(userId);
  };

  const handleClose = (): void => {
    if (userToClose) {
      closeUser({ id: userToClose });
      setUserToClose(null);
    }
  };

  const handlePurge = (): void => {
    if (userToPurge) {
      purgeUser({ id: userToPurge });
      setUserToPurge(null);
    }
  };

  const openBanModal = (userId: string, userName: string) => {
    setUserToBan({ id: userId, name: userName });
    setBanReason("");
    setBanExpiry("never");
    setCustomBanDays(1);
  };

  const getBanExpiryInSeconds = (): number | undefined => {
    switch (banExpiry) {
      case "never":
        return undefined; // No expiry
      case "1d":
        return 60 * 60 * 24; // 1 day in seconds
      case "7d":
        return 60 * 60 * 24 * 7; // 7 days in seconds
      case "30d":
        return 60 * 60 * 24 * 30; // 30 days in seconds
      case "custom":
        return 60 * 60 * 24 * customBanDays; // Custom days in seconds
      default:
        return undefined;
    }
  };

  const formatBanExpiry = (expiryTimestamp: number | null) => {
    if (!expiryTimestamp) return "Never";

    const expiryDate = new Date(expiryTimestamp);
    const now = new Date();

    // If it's expired, return that
    if (expiryDate < now) return "Expired";

    // Format the date
    const dateString = expiryDate.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

    // Calculate time remaining
    const timeRemaining = expiryDate.getTime() - now.getTime();
    const daysRemaining = Math.ceil(timeRemaining / (1000 * 60 * 60 * 24));

    return `${dateString} (${daysRemaining} days)`;
  };

  const handleBanUser = async () => {
    if (!userToBan) return;

    try {
      setIsBanningUser(true);
      await authClient.admin.banUser({
        userId: userToBan.id,
        banReason: banReason || "No reason provided",
        banExpiresIn: getBanExpiryInSeconds(),
      });

      toast.success(`User ${userToBan.name} has been banned`);
      setUserToBan(null);
      await invalidateListUsersQuery(queryClient);
    } catch (error) {
      toast.error(`Failed to ban user: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsBanningUser(false);
    }
  };

  const handleUnbanUser = async (userId: string) => {
    try {
      setIsUnbanningUser((prev) => ({ ...prev, [userId]: true }));
      await authClient.admin.unbanUser({
        userId,
      });

      toast.success("User has been unbanned");
      await invalidateListUsersQuery(queryClient);
    } catch (error) {
      toast.error(
        `Failed to unban user: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsUnbanningUser((prev) => ({ ...prev, [userId]: false }));
    }
  };

  const handleSetUserRole = async (userId: string, role: string): Promise<void> => {
    try {
      setIsSettingRole((prev) => ({ ...prev, [userId]: true }));
      const { error } = await authClient.admin.setRole({ userId, role });
      throwIfAuthClientError(error);
      toast.success("User Role updated");
      await invalidateListUsersQuery(queryClient);
    } catch (error) {
      toast.error(
        `Failed to change User Role: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsSettingRole((prev) => ({ ...prev, [userId]: false }));
    }
  };

  const handleVerifyEmail = async (userId: string): Promise<void> => {
    try {
      setIsVerifyingEmail((prev) => ({ ...prev, [userId]: true }));
      const { error } = await authClient.admin.updateUser({
        userId,
        data: { emailVerified: true },
      });
      throwIfAuthClientError(error);
      toast.success("Email marked as verified");
      await invalidateListUsersQuery(queryClient);
    } catch (error) {
      toast.error(
        `Failed to verify email: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsVerifyingEmail((prev) => ({ ...prev, [userId]: false }));
    }
  };

  const openSetPasswordModal = (userId: string, userName: string): void => {
    setUserToSetPassword({ id: userId, name: userName });
    setNewPassword("");
  };

  const handleSetPassword = async (): Promise<void> => {
    if (!userToSetPassword) return;
    if (!newPassword) {
      toast.error("Please enter a password");
      return;
    }

    try {
      setIsSettingPassword(true);
      const { error } = await authClient.admin.setUserPassword({
        userId: userToSetPassword.id,
        newPassword,
      });
      throwIfAuthClientError(error);
      toast.success(`Password updated for ${userToSetPassword.name}`);
      setUserToSetPassword(null);
      setNewPassword("");
    } catch (error) {
      toast.error(
        `Failed to set password: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsSettingPassword(false);
    }
  };

  const handleSetOnboardingUser = async (userId: string) => {
    const onboardingStep = window.prompt(`Set onboarding step for user ${userId}`, "4");
    const onboardingStepNumber = Number.parseInt(onboardingStep || "0", 10);
    if (onboardingStepNumber) {
      updateUser({
        userId,
        data: { onboarding: onboardingStepNumber },
      });
    }
  };

  const handleImpersonateUser = async (userId: string) => {
    try {
      setIsImpersonatingUser(true);
      await authClient.admin.impersonateUser({
        userId,
      });

      toast.success("Now impersonating user");
      window.location.assign("/"); // Force full reload to apply impersonated session immediately
    } catch (error) {
      setIsImpersonatingUser(false);
      toast.error(
        `Failed to impersonate user: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  };

  const openCreateUserModal = () => {
    setNewUserData({
      name: "",
      email: "",
      password: "",
      role: userRoles.defaultRole,
      locale: locales?.defaultLocale ?? "en",
    });
    setIsCreateUserModalOpen(true);
  };

  const handleCreateUser = async () => {
    if (!newUserData.name || !newUserData.email || !newUserData.password) {
      toast.error("Please fill in all required fields");
      return;
    }

    try {
      setIsCreatingUser(true);
      await authClient.admin.createUser(
        {
          name: newUserData.name,
          email: newUserData.email,
          password: newUserData.password,
          role: newUserData.role,
        } as Parameters<typeof authClient.admin.createUser>[0],
        {
          headers: {
            [ADMIN_CREATE_VERIFIED_USER_HEADER]: ADMIN_CREATE_VERIFIED_USER_HEADER_VALUE,
            ...(locales ? { [USER_LOCALE_HEADER]: newUserData.locale } : {}),
          },
        }
      );

      toast.success(`User ${newUserData.name} has been created`);
      setIsCreateUserModalOpen(false);
      await invalidateListUsersQuery(queryClient);
    } catch (error) {
      toast.error(
        `Failed to create user: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleNewUserDataChange = (field: keyof typeof newUserData, value: string) => {
    setNewUserData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleRoleSelectChange = (key: Key | null): void => {
    if (key === null) return;
    handleNewUserDataChange("role", String(key));
  };

  const openUsageModal = (userId: string, userName: string) => {
    setUserForUsage({ id: userId, name: userName });
    refetchUsage();
  };

  const formatTokenCount = (count: number | null | undefined): string => {
    if (count === null || count === undefined) return "—";
    return count.toLocaleString();
  };

  const formatCost = (cost: number | null | undefined): string => {
    if (cost === null || cost === undefined) return "—";
    return `$${cost.toFixed(4)}`;
  };

  const createAccountClaimCodeMutation = useMutation(
    trpc.auth.createAccountClaimCode.mutationOptions()
  );

  const generateAccountClaimMagicLinkMutation = useMutation(
    trpc.auth.generateAccountClaimMagicLink.mutationOptions()
  );

  const openMagicLinkModal = (userId: string, userName: string, userEmail: string | null) => {
    setUserForMagicLink({ id: userId, name: userName, email: userEmail });
    setClaimEmail(userEmail ?? "");
    setGeneratedMagicLink(null);
  };

  const handleGenerateMagicLink = async () => {
    if (!enableAccountClaimActions) {
      toast.error("Account claim actions are not available in this app");
      return;
    }

    if (!userForMagicLink) return;

    const normalizedEmail = claimEmail.trim().toLowerCase();
    if (!normalizedEmail) {
      toast.error("Email is required");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      toast.error("Please enter a valid email address");
      return;
    }

    try {
      setIsGeneratingMagicLink(true);
      const claim = await createAccountClaimCodeMutation.mutateAsync({
        userId: userForMagicLink.id,
      });
      const link = await generateAccountClaimMagicLinkMutation.mutateAsync({
        claimId: claim.id,
        email: normalizedEmail,
      });
      setGeneratedMagicLink(link.url);
      toast.success("Magic login link generated");
    } catch (error) {
      toast.error(
        `Failed to generate magic link: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      setIsGeneratingMagicLink(false);
    }
  };

  const copyGeneratedMagicLink = async () => {
    if (!generatedMagicLink) return;

    try {
      await navigator.clipboard.writeText(generatedMagicLink);
      toast.success("Magic link copied");
    } catch {
      toast.error("Failed to copy link");
    }
  };

  const closeMagicLinkModal = (): void => {
    setUserForMagicLink(null);
    setGeneratedMagicLink(null);
    setClaimEmail("");
  };

  const columns: NuqsTableColumn<AdminUserRow>[] = [
    {
      id: "id",
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => <span className="font-mono text-xs">{String(row.original.id)}</span>,
      enableSorting: false,
    },
    {
      id: "name",
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => row.original.name,
      enableSorting: true,
    },
    {
      id: "email",
      accessorKey: "email",
      header: "Email",
      cell: ({ row }) => row.original.email,
      enableSorting: true,
    },
    {
      id: "emailVerified",
      accessorKey: "emailVerified",
      header: "Email verified",
      cell: ({ row }) => (row.original.emailVerified ? "Verified" : "Unverified"),
      enableSorting: false,
    },
    {
      id: "role",
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => {
        const user = row.original;
        const selectedRole = user.role || userRoles.defaultRole;
        const roleChangeBlockReason = getUserRoleChangeBlockReason({
          user,
          currentUserId,
          activeAdminCount,
        });
        const roleSelect = (
          <Select
            aria-label={`Role for ${user.email}`}
            selectedKey={selectedRole}
            isDisabled={Boolean(roleChangeBlockReason) || Boolean(isSettingRole[user.id])}
            onSelectionChange={(key) => {
              if (key === null || key === selectedRole) return;
              void handleSetUserRole(user.id, String(key));
            }}
          >
            <Select.Trigger className="min-h-9">
              <Select.Value>{getUserRoleLabel(selectedRole)}</Select.Value>
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {userRoleOptions.map((roleOption) => (
                  <ListBox.Item
                    className="text-sm"
                    key={roleOption.value}
                    id={roleOption.value}
                    textValue={roleOption.label}
                  >
                    {roleOption.label}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        );

        if (!roleChangeBlockReason) {
          return roleSelect;
        }

        return (
          <Tooltip>
            <Tooltip.Trigger>
              <span className="inline-flex">{roleSelect}</span>
            </Tooltip.Trigger>
            <Tooltip.Content>{roleChangeBlockReason}</Tooltip.Content>
          </Tooltip>
        );
      },
      enableSorting: true,
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const user = row.original;
        if (isClosed(user)) {
          return (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-200 text-neutral-800">
              Closed
            </span>
          );
        }
        return user.banned ? (
          <Tooltip>
            <Tooltip.Trigger>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                Banned
                {user.banReason ? <Info className="h-3 w-3" /> : null}
              </span>
            </Tooltip.Trigger>
            <Tooltip.Content>
              <div className="space-y-1 text-xs">
                <p>
                  <strong>Reason:</strong> {user.banReason || "No reason provided"}
                </p>
                {user.banExpires ? (
                  <p className="flex items-center gap-1">
                    <CalendarClock className="h-3 w-3" />
                    <span>
                      <strong>Expires:</strong>{" "}
                      {formatBanExpiry(
                        user.banExpires instanceof Date
                          ? user.banExpires.getTime()
                          : new Date(user.banExpires).getTime()
                      )}
                    </span>
                  </p>
                ) : null}
              </div>
            </Tooltip.Content>
          </Tooltip>
        ) : (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
            Active
          </span>
        );
      },
      enableSorting: false,
    },
    {
      id: "onboarding",
      header: "Onboarding",
      cell: ({ row }) => {
        const onboarding = (row.original as { onboarding?: string | number }).onboarding;
        return onboarding ?? "—";
      },
      enableSorting: false,
    },
    {
      id: "createdAt",
      accessorKey: "createdAt",
      header: "Created At",
      cell: ({ row }) => {
        const d = row.original.createdAt;
        return d ? new Date(d).toLocaleDateString() : "N/A";
      },
      enableSorting: true,
    },
    {
      id: "actions",
      header: () => <span className="text-right block">Actions</span>,
      cell: ({ row }) => {
        const user = row.original;
        return (
          <div className="flex justify-end">
            <Dropdown>
              <Dropdown.Trigger>
                <Button variant="ghost" size="sm" isIconOnly aria-label="User actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </Dropdown.Trigger>
              <Dropdown.Popover placement="bottom end">
                <Dropdown.Menu aria-label="User actions">
                  <Dropdown.Item key="onboarding" onPress={() => handleSetOnboardingUser(user.id)}>
                    Set Onboarding
                  </Dropdown.Item>
                  {user.emailVerified ? null : (
                    <Dropdown.Item
                      key="verify-email"
                      onPress={() => void handleVerifyEmail(user.id)}
                      isDisabled={isVerifyingEmail[user.id]}
                    >
                      {isVerifyingEmail[user.id] ? (
                        <>
                          <Spinner className="mr-2 h-3 w-3" />
                          Verifying...
                        </>
                      ) : (
                        "Verify Email"
                      )}
                    </Dropdown.Item>
                  )}
                  <Dropdown.Item
                    key="set-password"
                    onPress={() => openSetPasswordModal(user.id, user.name)}
                  >
                    Set Password
                  </Dropdown.Item>
                  <Dropdown.Item
                    key="usage"
                    onPress={() => openUsageModal(user.id, user.name)}
                    className={enableAiUsage ? "" : "hidden"}
                  >
                    <span className="flex items-center gap-2">
                      <BarChart3 className="h-4 w-4" />
                      View AI Usage
                    </span>
                  </Dropdown.Item>
                  <Dropdown.Item
                    key="impersonate"
                    onPress={() => handleImpersonateUser(user.id)}
                    isDisabled={Boolean(user.banned) || isImpersonatingUser}
                  >
                    {isImpersonatingUser ? (
                      <>
                        <Spinner className="mr-2 h-3 w-3" />
                        Impersonating...
                      </>
                    ) : (
                      "Impersonate"
                    )}
                  </Dropdown.Item>
                  <Dropdown.Item
                    key="magic-link"
                    onPress={() => openMagicLinkModal(user.id, user.name, user.email ?? null)}
                    className={enableAccountClaimActions ? "" : "hidden"}
                  >
                    <span className="flex items-center gap-2">
                      <Link2 className="h-4 w-4" />
                      Generate Magic Login Link
                    </span>
                  </Dropdown.Item>
                  {isClosed(user) ? (
                    <>
                      <Dropdown.Item
                        key="restore"
                        onPress={() => restoreUser({ id: user.id })}
                        isDisabled={isRestoring}
                      >
                        Restore
                      </Dropdown.Item>
                      <Dropdown.Item key="purge" onPress={() => setUserToPurge(user.id)}>
                        Purge
                      </Dropdown.Item>
                    </>
                  ) : (
                    <>
                      {user.banned ? (
                        <Dropdown.Item
                          key="unban"
                          onPress={() => handleUnbanUser(user.id)}
                          isDisabled={isUnbanningUser[user.id]}
                        >
                          {isUnbanningUser[user.id] ? (
                            <>
                              <Spinner className="mr-2 h-3 w-3" />
                              Unbanning...
                            </>
                          ) : (
                            "Unban"
                          )}
                        </Dropdown.Item>
                      ) : (
                        <Dropdown.Item key="ban" onPress={() => openBanModal(user.id, user.name)}>
                          Ban
                        </Dropdown.Item>
                      )}
                      <Dropdown.Item key="close" onPress={() => confirmClose(user.id)}>
                        Close
                      </Dropdown.Item>
                    </>
                  )}
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
          </div>
        );
      },
      enableSorting: false,
    },
  ];

  if (listQuery.isPending && !listQuery.data) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  const usersList = users ?? [];

  return (
    <div className="space-y-4 p-4">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold">User Management</h2>

        <Button onPress={openCreateUserModal} size="sm">
          <UserPlus className="h-4 w-4 mr-2" />
          Create User
        </Button>
      </div>

      <NuqsTable<AdminUserRow>
        data={usersList}
        total={totalUsers}
        columns={columns}
        tableProps={tableParams}
        showGlobalSearch
        hideFilters
      />

      <Modal
        isOpen={!!userToClose}
        onOpenChange={(open) => {
          if (!open) setUserToClose(null);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Heading className="text-lg font-semibold">Close this User?</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <p className="text-sm text-muted-foreground">
                  They will not be able to sign in. You can Restore them until they are Purged.
                </p>
              </Modal.Body>
              <Modal.Footer>
                <Button variant="outline" onPress={() => setUserToClose(null)}>
                  Cancel
                </Button>
                <Button variant="danger" onPress={handleClose} isDisabled={isClosing}>
                  {isClosing ? <Spinner className="mr-2 h-4 w-4" /> : null}
                  Close
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal
        isOpen={!!userToPurge}
        onOpenChange={(open) => {
          if (!open) setUserToPurge(null);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Heading className="text-lg font-semibold">Purge this User?</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <p className="text-sm text-muted-foreground">
                  This permanently removes the User. It cannot be undone.
                </p>
              </Modal.Body>
              <Modal.Footer>
                <Button variant="outline" onPress={() => setUserToPurge(null)}>
                  Cancel
                </Button>
                <Button variant="danger" onPress={handlePurge} isDisabled={isPurging}>
                  {isPurging ? <Spinner className="mr-2 h-4 w-4" /> : null}
                  Purge
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {/* Ban user modal */}
      <Modal
        isOpen={!!userToBan}
        onOpenChange={(open) => {
          if (!open) setUserToBan(null);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleBanUser();
                }}
                className="contents"
              >
                <Modal.Header>
                  <Modal.Heading className="text-lg font-semibold">Ban User</Modal.Heading>
                </Modal.Header>

                <Modal.Body className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {userToBan &&
                      `You are about to ban ${userToBan.name}. This will prevent them from signing in.`}
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor={banReasonInputId}>Ban Reason</Label>
                    <Input
                      id={banReasonInputId}
                      placeholder="Enter reason for ban"
                      value={banReason}
                      onChange={(e) => setBanReason(e.target.value)}
                      variant="secondary"
                    />
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-medium">Ban Duration</p>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant={banExpiry === "never" ? "primary" : "outline"}
                        onPress={() => setBanExpiry("never")}
                      >
                        Permanent
                      </Button>
                      <Button
                        type="button"
                        variant={banExpiry === "1d" ? "primary" : "outline"}
                        onPress={() => setBanExpiry("1d")}
                      >
                        1 Day
                      </Button>
                      <Button
                        type="button"
                        variant={banExpiry === "7d" ? "primary" : "outline"}
                        onPress={() => setBanExpiry("7d")}
                      >
                        7 Days
                      </Button>
                      <Button
                        type="button"
                        variant={banExpiry === "30d" ? "primary" : "outline"}
                        onPress={() => setBanExpiry("30d")}
                      >
                        30 Days
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id={customDurationId}
                        checked={banExpiry === "custom"}
                        onChange={(e) =>
                          e.target.checked ? setBanExpiry("custom") : setBanExpiry("never")
                        }
                      />
                      <label htmlFor={customDurationId} className="text-sm font-medium">
                        Custom Duration
                      </label>
                    </div>

                    {banExpiry === "custom" && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="flex flex-1 flex-col gap-2">
                          <Label htmlFor={`${customDurationId}-days`}>Custom duration (days)</Label>
                          <Input
                            id={`${customDurationId}-days`}
                            type="number"
                            min={1}
                            value={customBanDays.toString()}
                            onChange={(e) => setCustomBanDays(Number(e.target.value))}
                            variant="secondary"
                          />
                        </div>
                        <span className="text-sm sm:pt-8">Days</span>
                      </div>
                    )}
                  </div>
                </Modal.Body>

                <Modal.Footer>
                  <Button variant="outline" type="button" onPress={() => setUserToBan(null)}>
                    Cancel
                  </Button>
                  <Button variant="danger" type="submit" isDisabled={isBanningUser}>
                    {isBanningUser ? <Spinner className="mr-2 h-4 w-4" /> : null}
                    {isBanningUser ? "Banning..." : "Ban User"}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {/* Create user modal */}
      <Modal
        isOpen={isCreateUserModalOpen}
        onOpenChange={(open) => {
          if (!open) setIsCreateUserModalOpen(false);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCreateUser();
                }}
                className="contents"
              >
                <Modal.Header>
                  <Modal.Heading className="text-lg font-semibold">Create New User</Modal.Heading>
                </Modal.Header>

                <Modal.Body className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Fill in the details below to create a new user account.
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor={nameInputId}>Name *</Label>
                    <Input
                      id={nameInputId}
                      placeholder="Enter user's name"
                      value={newUserData.name}
                      onChange={(e) => handleNewUserDataChange("name", e.target.value)}
                      variant="secondary"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={emailInputId}>Email *</Label>
                    <Input
                      id={emailInputId}
                      type="email"
                      placeholder="Enter user's email"
                      value={newUserData.email}
                      onChange={(e) => handleNewUserDataChange("email", e.target.value)}
                      variant="secondary"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={passwordInputId}>Password *</Label>
                    <Input
                      id={passwordInputId}
                      type="password"
                      placeholder="Enter password"
                      value={newUserData.password}
                      onChange={(e) => handleNewUserDataChange("password", e.target.value)}
                      variant="secondary"
                    />
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-medium" id={roleSelectId}>
                      Role
                    </p>
                    <Select
                      aria-label="Select role"
                      aria-labelledby={roleSelectId}
                      selectedKey={newUserData.role}
                      onSelectionChange={handleRoleSelectChange}
                    >
                      <Select.Trigger>
                        <Select.Value />
                        <Select.Indicator />
                      </Select.Trigger>
                      <Select.Popover>
                        <ListBox>
                          {userRoleOptions.map((roleOption) => (
                            <ListBox.Item
                              className="text-sm"
                              key={roleOption.value}
                              id={roleOption.value}
                              textValue={roleOption.label}
                            >
                              {roleOption.label}
                              <ListBox.ItemIndicator />
                            </ListBox.Item>
                          ))}
                        </ListBox>
                      </Select.Popover>
                    </Select>
                  </div>

                  {locales ? (
                    <AuthLocaleSelect
                      value={newUserData.locale}
                      onChange={(locale) => handleNewUserDataChange("locale", locale)}
                    />
                  ) : null}
                </Modal.Body>

                <Modal.Footer>
                  <Button
                    variant="outline"
                    type="button"
                    onPress={() => setIsCreateUserModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" isDisabled={isCreatingUser}>
                    {isCreatingUser ? <Spinner className="mr-2 h-4 w-4" /> : null}
                    {isCreatingUser ? "Creating..." : "Create User"}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {/* AI Usage modal */}
      <Modal
        isOpen={!!userForUsage}
        onOpenChange={(open) => {
          if (!open) setUserForUsage(null);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <Modal.Header className="flex flex-col gap-1">
                <Modal.Heading className="text-lg font-semibold flex items-center gap-2">
                  <BarChart3 className="h-5 w-5" />
                  AI Usage
                </Modal.Heading>
                <p className="text-sm text-default-600">
                  {userForUsage && `Usage statistics for ${userForUsage.name}`}
                </p>
              </Modal.Header>

              <Modal.Body>
                {isLoadingUsage ? (
                  <div className="flex justify-center py-8">
                    <Spinner />
                  </div>
                ) : usageData ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-4 rounded-lg bg-default-100">
                        <p className="text-sm text-default-600">Input Tokens</p>
                        <p className="text-2xl font-semibold">
                          {formatTokenCount(usageData.inputTokens)}
                        </p>
                      </div>
                      <div className="p-4 rounded-lg bg-default-100">
                        <p className="text-sm text-default-600">Output Tokens</p>
                        <p className="text-2xl font-semibold">
                          {formatTokenCount(usageData.outputTokens)}
                        </p>
                      </div>
                      <div className="p-4 rounded-lg bg-default-100">
                        <p className="text-sm text-default-600">Total Tokens</p>
                        <p className="text-2xl font-semibold">
                          {formatTokenCount(usageData.totalTokens)}
                        </p>
                      </div>
                      <div className="p-4 rounded-lg bg-primary-100">
                        <p className="text-sm text-primary-600">{t("ai.usage.monthlyCost")}</p>
                        <p className="text-2xl font-semibold text-primary">
                          {formatCost(usageData.cost)}
                        </p>
                        {usageData.missingCost > 0 && (
                          <p>{t("ai.usage.missingCost", { count: usageData.missingCost })}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-default-600">No usage data available</div>
                )}
              </Modal.Body>

              <Modal.Footer>
                <Button variant="outline" onPress={() => setUserForUsage(null)}>
                  Close
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {/* Magic login link modal */}
      <Modal
        isOpen={!!userForMagicLink}
        onOpenChange={(open) => {
          if (!open) {
            setUserForMagicLink(null);
            setGeneratedMagicLink(null);
            setClaimEmail("");
          }
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenerateMagicLink();
                }}
                className="contents"
              >
                <Modal.Header>
                  <Modal.Heading className="text-lg font-semibold">
                    Generate Magic Login Link
                  </Modal.Heading>
                </Modal.Header>

                <Modal.Body className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {userForMagicLink &&
                      `Generate a one-time claim sign-in link for ${userForMagicLink.name}.`}
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor={magicLinkEmailInputId}>Claim email</Label>
                    <Input
                      id={magicLinkEmailInputId}
                      type="email"
                      placeholder="person@example.com"
                      value={claimEmail}
                      onChange={(e) => setClaimEmail(e.target.value)}
                      variant="secondary"
                    />
                    <p className="text-sm text-muted-foreground">
                      This email is used for provider linking and future sign-ins.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={generatedMagicLinkInputId}>Generated link</Label>
                    <Input
                      id={generatedMagicLinkInputId}
                      value={generatedMagicLink ?? ""}
                      readOnly
                      variant="secondary"
                      placeholder="Generate link to see it here"
                    />
                  </div>
                </Modal.Body>

                <Modal.Footer>
                  <Button variant="outline" type="button" onPress={closeMagicLinkModal}>
                    Close
                  </Button>
                  <Button
                    variant="outline"
                    type="button"
                    onPress={() => void copyGeneratedMagicLink()}
                    isDisabled={!generatedMagicLink}
                  >
                    <Copy className="h-4 w-4 mr-2" />
                    Copy Link
                  </Button>
                  <Button variant="primary" type="submit" isDisabled={isGeneratingMagicLink}>
                    {isGeneratingMagicLink ? <Spinner className="mr-2 h-4 w-4" /> : null}
                    {isGeneratingMagicLink ? "Generating..." : "Generate Link"}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {/* Set password modal */}
      <Modal
        isOpen={!!userToSetPassword}
        onOpenChange={(open) => {
          if (!open) {
            setUserToSetPassword(null);
            setNewPassword("");
          }
        }}
      >
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSetPassword();
                }}
                className="contents"
              >
                <Modal.Header>
                  <Modal.Heading className="text-lg font-semibold">Set Password</Modal.Heading>
                </Modal.Header>

                <Modal.Body className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {userToSetPassword ? `Set a new password for ${userToSetPassword.name}.` : null}
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor={setPasswordInputId}>Password *</Label>
                    <Input
                      id={setPasswordInputId}
                      type="password"
                      placeholder="Enter password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      variant="secondary"
                    />
                  </div>
                </Modal.Body>

                <Modal.Footer>
                  <Button
                    variant="outline"
                    type="button"
                    onPress={() => {
                      setUserToSetPassword(null);
                      setNewPassword("");
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" isDisabled={isSettingPassword}>
                    {isSettingPassword ? <Spinner className="mr-2 h-4 w-4" /> : null}
                    {isSettingPassword ? "Saving..." : "Set Password"}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}
