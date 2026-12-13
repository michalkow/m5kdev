import {
  type AuthLocaleConfig,
  createLocaleValueSchema,
} from "@m5kdev/commons/modules/auth/auth.locale";
import {
  type AuthRolesConfig,
  createRoleValueSchema,
  DEFAULT_AUTH_ROLES,
  type NormalizedAuthRolesConfig,
  normalizeAuthRolesConfig,
} from "@m5kdev/commons/modules/auth/auth.roles";
import { queryListOutput, querySchema } from "@m5kdev/commons/modules/schemas/query.schema";
import { createSelectSchema } from "drizzle-zod";
import { z } from "zod";
import {
  accountClaimMagicLinks,
  accountClaims,
  members,
  organizations,
  users,
  waitlist,
} from "./auth.db";

const closeByIdInput = z.object({
  id: z.string(),
});

export const closeOrganizationSchemas = {
  input: {
    close: z.object({
      name: z.string(),
    }),
    id: closeByIdInput,
  },
  output: {
    closed: z.object({
      id: z.string(),
      closedAt: z.date(),
    }),
  },
};

export const closeUserSchemas = {
  input: {
    close: z.object({
      email: z.string(),
    }),
    id: closeByIdInput,
  },
  output: {
    closed: z.object({
      id: z.string(),
      closedAt: z.date(),
    }),
  },
};

export const settingsSchemas = {
  output: {
    record: z.record(z.string(), z.unknown()),
    flags: z.array(z.string()),
    onboarding: z.number(),
    locale: z.string(),
  },
  input: {
    patchRecord: z.record(z.string(), z.unknown()),
    flags: z.array(z.string()),
    onboarding: z.number(),
    setLocale: (config: AuthLocaleConfig) =>
      z.object({
        locale: createLocaleValueSchema(config),
      }),
  },
};

export const adminUserSummarySchema = createSelectSchema(users).pick({
  id: true,
  name: true,
  email: true,
  role: true,
  banned: true,
  emailVerified: true,
  closedAt: true,
});

export const organizationSchema = createSelectSchema(organizations).omit({
  stripeCustomerId: true,
  stripeSandboxCustomerId: true,
  allowCardlessTrial: true,
  cardlessTrialConsumed: true,
});
const organizationMemberSchema = createSelectSchema(members).extend({
  user: adminUserSummarySchema.nullable(),
  invitationId: z.string().nullable(),
});

export function createOrganizationSchemas(roles: AuthRolesConfig | NormalizedAuthRolesConfig) {
  const normalizedRoles = normalizeAuthRolesConfig(roles);
  const organizationRoleSchema = createRoleValueSchema(normalizedRoles.organization);

  return {
    output: {
      single: organizationSchema,
      list: queryListOutput(organizationSchema),
      simple: organizationSchema.omit({
        metadata: true,
        preferences: true,
        flags: true,
      }),
      child: organizationSchema.omit({
        preferences: true,
        flags: true,
      }),
      admin: organizationSchema.omit({
        metadata: true,
        preferences: true,
        flags: true,
      }),
      member: organizationMemberSchema,
      members: z.object({
        organization: organizationSchema.omit({
          metadata: true,
          preferences: true,
          flags: true,
        }),
        members: organizationMemberSchema.array(),
      }),
      adminUsers: queryListOutput(adminUserSummarySchema),
      transferOwner: z.object({
        previousOwner: z.object({
          id: z.string(),
          role: z.string(),
        }),
        owner: z.object({
          id: z.string(),
          role: z.string(),
        }),
      }),
    },
    input: {
      list: querySchema,

      adminMembers: z.object({
        organizationId: z.string(),
      }),
      transferOwner: z.object({
        organizationId: z.string(),
        memberId: z.string(),
      }),
      create: z.object({
        name: z.string(),
        currency: z.string().optional(),
      }),
      updateChild: z.object({
        id: z.string(),
        name: z.string().min(1),
        metadata: z.record(z.string(), z.unknown()).optional(),
      }),
      createAdmin: z.object({
        name: z.string(),
        slug: z.string(),
        type: organizationSchema.shape.type.optional(),
        locale: z.string(),
      }),
      updateAdmin: z.object({
        id: z.string(),
        name: z.string().min(1).optional(),
        slug: z.string().min(1).optional(),
        type: organizationSchema.shape.type.optional(),
        parentId: z.string().nullable().optional(),
      }),
      addAdminMember: z.object({
        organizationId: z.string(),
        userId: z.string(),
        role: organizationRoleSchema,
      }),
      updateAdminMemberRole: z.object({
        organizationId: z.string(),
        memberId: z.string(),
        role: organizationRoleSchema,
      }),
      removeAdminMember: z.object({
        organizationId: z.string(),
        memberId: z.string(),
      }),
    },
    roles: normalizedRoles,
  };
}

export type OrganizationSchemas = ReturnType<typeof createOrganizationSchemas>;

export const organizationSchemas = createOrganizationSchemas(DEFAULT_AUTH_ROLES);

export const organizationSignupSchemas = {
  input: z.object({ name: z.string().trim().min(1).max(200) }),
  intent: z.object({ trialPriceId: z.string().optional(), currency: z.string().optional() }),
  options: z.object({
    organizations: organizationSchemas.output.simple.array(),
    invitations: z.array(
      z.object({
        id: z.string(),
        organizationId: z.string(),
        name: z.string(),
        role: z.string(),
        url: z.string(),
      })
    ),
    billingRequired: z.boolean(),
  }),
};

export const waitlistSchema = createSelectSchema(waitlist);
export const accountClaimSchema = createSelectSchema(accountClaims);

const continuationLinkSchema = z.object({ url: z.url() });
export const waitlistSchemas = {
  output: {
    link: continuationLinkSchema,
    single: waitlistSchema.omit({ code: true, expiresAt: true }),
    full: waitlistSchema,
    claim: waitlistSchema.omit({ code: true }),
    simple: waitlistSchema.pick({
      id: true,
      email: true,
      name: true,
      createdAt: true,
      updatedAt: true,
      status: true,
    }),
  },
  input: {
    link: z.object({ id: z.string() }),
    create: z.object({
      name: z.string().optional(),
    }),
    add: z.object({
      email: z.string(),
    }),
    invite: z.object({
      email: z.string(),
      name: z.string().optional(),
    }),
    inviteFrom: z.object({
      id: z.string(),
    }),
    remove: z.object({
      id: z.string(),
    }),
    join: z.object({
      email: z.string(),
    }),
    validateCode: z.object({
      code: z.string(),
      experienceFlow: z.string().min(1).optional(),
    }),
  },
};

export const organizationMemberListItemSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  userId: z.string().nullable(),
  email: z.string().nullable(),
  name: z.string(),
  image: z.string().nullable(),
  role: z.string(),
  createdAt: z.date(),
  deletedAt: z.date().nullable(),
  invitationId: z.string().nullable(),
  user: adminUserSummarySchema.nullable(),
});

export const invitationSchemas = {
  output: {
    link: continuationLinkSchema,
    read: z.object({
      organizationId: z.string(),
      email: z.string(),
      name: z.string().nullable(),
      slug: z.string().nullable(),
      logo: z.string().nullable(),
    }),
    role: z.object({
      id: z.string(),
      role: z.string(),
    }),
    name: z.object({
      id: z.string(),
      name: z.string(),
    }),
    invite: z.object({
      member: z.object({
        id: z.string(),
        organizationId: z.string(),
        userId: z.string().nullable(),
        email: z.string(),
        name: z.string(),
        role: z.string(),
      }),
      invitation: z.object({
        id: z.string(),
        memberId: z.string().nullable(),
        email: z.string(),
        role: z.string().nullable(),
        status: z.string(),
        expiresAt: z.date(),
      }),
    }),
    members: organizationMemberListItemSchema.array(),
    accept: z.object({
      organizationId: z.string(),
      memberId: z.string(),
      role: z.string(),
    }),
    cancel: z.object({
      invitationId: z.string(),
      memberId: z.string().nullable(),
    }),
    removed: z.object({
      id: z.string(),
    }),
  },
  input: {
    link: z.object({ id: z.string(), path: z.string().optional() }),
    read: z.object({
      id: z.string(),
      experienceFlow: z.string().min(1).optional(),
    }),
    invite: z.object({
      email: z.string(),
      role: z.string(),
    }),
    updateMemberRole: z.object({
      memberId: z.string(),
      role: z.string(),
    }),
    updateMemberName: z.object({
      memberId: z.string(),
      name: z.string().trim().min(1),
    }),
    accept: z.object({
      id: z.string(),
      experienceFlow: z.string().min(1).optional(),
    }),
    cancel: z.object({
      invitationId: z.string(),
    }),
    remove: z.object({
      memberId: z.string(),
    }),
  },
};

export const accountClaimSchemas = {
  output: {
    claim: accountClaimSchema.omit({ code: true }),
    status: accountClaimSchema.omit({ code: true }).extend({ hasPassword: z.boolean() }),
    list: accountClaimSchema.pick({
      id: true,
      claimUserId: true,
      status: true,
      expiresAt: true,
      claimedAt: true,
      claimedEmail: true,
      createdAt: true,
      updatedAt: true,
    }),
  },
};

export const accountClaimMagicLinkSchema = createSelectSchema(accountClaimMagicLinks);
const accountClaimMagicLinkOutputSchema = accountClaimMagicLinkSchema.omit({ token: true });

const claimContinuationInput = z.object({
  claimId: z.string().optional(),
  experienceFlow: z.string().min(1).optional(),
});
export const accountClaimMagicLinkSchemas = {
  output: {
    single: accountClaimMagicLinkOutputSchema,
  },
  input: {
    continuation: claimContinuationInput.optional(),
    create: z.object({
      userId: z.string(),
      expiresInHours: z.number().optional(),
    }),
    generateLink: z.object({
      claimId: z.string(),
      email: z.string().email().optional(),
    }),
    listLinks: z.object({
      claimId: z.string(),
    }),
    setEmail: claimContinuationInput.extend({ email: z.string().email() }),
  },
};
