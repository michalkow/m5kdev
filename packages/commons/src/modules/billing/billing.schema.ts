import { z } from "zod";
import { experienceIdSchema } from "../app/experience.schema";
import { queryListOutput, querySchema } from "../schemas/query.schema";

export const stripeEnvironmentSchema = z.enum(["production", "sandbox"]);

export const billingSchema = z.object({
  id: z.string(),
  plan: z.string(),
  referenceId: z.string(),
  stripeCustomerId: z.string().nullish(),
  stripeSubscriptionId: z.string().nullish(),
  status: z.string(),
  periodStart: z.date().nullish(),
  periodEnd: z.date().nullish(),
  cancelAtPeriodEnd: z.boolean().nullish(),
  cancelAt: z.date().nullish(),
  canceledAt: z.date().nullish(),
  seats: z.number().nullish(),
  memberId: z.string().nullish(),
  trialStart: z.date().nullish(),
  trialEnd: z.date().nullish(),
  priceId: z.string().nullish(),
  interval: z.string().nullish(),
  intervalCount: z.number().nullish(),
  intervalPicked: z.boolean().nullish(),
  unitAmount: z.number().nullish(),
  discounts: z.array(z.string()).nullish(),
  environment: stripeEnvironmentSchema.nullish(),
});

export type BillingSchema = z.infer<typeof billingSchema>;

export const activeSubscriptionSchema = billingSchema.extend({
  ownerMustAddPaymentMethod: z.boolean(),
});

export type ActiveSubscription = z.infer<typeof activeSubscriptionSchema>;

export const billingCouponSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  percentOff: z.number().nullable(),
  amountOff: z.number().nullable(),
  currency: z.string().nullable(),
  duration: z.enum(["forever", "once", "repeating"]).nullable(),
  durationInMonths: z.number().nullable(),
  valid: z.boolean(),
});

export const billingCouponListOutputSchema = z.array(billingCouponSchema);

export const organizationIdInputSchema = z.object({
  organizationId: z.string(),
});

export const MAX_TRIAL_DAYS = 730;

export const createAdminSubscriptionInputSchema = z.object({
  organizationId: z.string(),
  priceId: z.string(),
  couponId: z.string().optional(),
  trialDays: z.number().int().min(1).max(MAX_TRIAL_DAYS).optional(),
});

export const applyAdminCouponInputSchema = z.object({
  organizationId: z.string(),
  couponId: z.string(),
});

export const setOrganizationCurrencyInputSchema = z.object({
  organizationId: z.string(),
  currency: z.string(),
});

export const testPlanSchema = z
  .object({
    name: z.string().trim().min(1),
    bundles: z.array(z.string().min(1)),
  })
  .strict();

export const setAdminTestPlanInputSchema = z.object({
  organizationId: z.string().min(1),
  testPlanName: z.string().min(1).nullable(),
});

export const organizationAccessSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("test_plan"), planName: z.string() }),
  z.object({ kind: z.literal("legacy_exemption") }),
  z.object({ kind: z.literal("subscription"), planName: z.string() }),
  z.object({ kind: z.literal("none") }),
]);

export const organizationAccessSchema = z.object({
  organizationId: z.string(),
  experienceId: experienceIdSchema.optional(),
  environment: stripeEnvironmentSchema,
  source: organizationAccessSourceSchema,
  hasAccess: z.boolean(),
  bundles: z.array(z.string()),
  allowedCapabilities: z.array(z.string()),
});
export type OrganizationAccess = z.infer<typeof organizationAccessSchema>;

/** @deprecated Migration only until #167; see docs/agents/test-plan-migration.md. */
export const setAdminBillingExemptInputSchema = z.object({
  organizationId: z.string(),
  billingExempt: z.boolean(),
});

export const setAdminAllowCardlessTrialInputSchema = z.object({
  organizationId: z.string(),
  allowCardlessTrial: z.boolean(),
});

export const cancelAdminSubscriptionInputSchema = z.object({
  organizationId: z.string(),
  when: z.enum(["immediate", "period_end"]),
});

export const adminAccessEvaluationSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("ready"), value: organizationAccessSchema }),
  z.object({
    state: z.literal("error"),
    reason: z.literal("unknown_test_plan"),
    testPlanName: z.string(),
  }),
]);
export type AdminAccessEvaluation = z.infer<typeof adminAccessEvaluationSchema>;

export const experienceAccessSchema = z.object({
  id: experienceIdSchema,
  name: z.string(),
  product: z.string(),
  state: z.enum(["available", "partial", "unavailable", "error"]),
  reason: z.enum([
    "all_capabilities",
    "partial_capabilities",
    "no_capabilities",
    "no_access",
    "unknown_test_plan",
    "unrestricted",
    "unsupported_product",
  ]),
  supportedCapabilities: z.array(z.string()),
  allowedCapabilities: z.array(z.string()),
  missingCapabilities: z.array(z.string()),
});
export const adminProductAccessSchema = z.object({
  organizationId: z.string(),
  environment: stripeEnvironmentSchema,
  access: adminAccessEvaluationSchema,
  subscription: billingSchema.nullable(),
  experiences: z.array(experienceAccessSchema),
});
export type ExperienceAccess = z.infer<typeof experienceAccessSchema>;

export const adminOrganizationBillingRowSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  organizationName: z.string(),
  currency: z.string().nullable(),
  stripeCustomerId: z.string().nullable(),
  defaultTrialDays: z.number().nullable(),
  billingExempt: z.boolean(),
  allowCardlessTrial: z.boolean(),
  openSubscription: z.boolean(),
  subscription: billingSchema.nullable(),
  coupon: billingCouponSchema.nullable(),
  access: adminAccessEvaluationSchema,
});

export const billingAdminListInputSchema = querySchema;
export const billingAdminListOutputSchema = queryListOutput(
  adminOrganizationBillingRowSchema
).extend({
  environment: stripeEnvironmentSchema,
});

export const entitlementDecisionReasonSchema = z.enum([
  "allowed",
  "no_subscription",
  "missing_capability",
  "unsupported_product",
]);

export const entitlementDecisionSchema = z.object({
  capability: z.string(),
  allowed: z.boolean(),
  reason: entitlementDecisionReasonSchema,
});

export const entitlementSnapshotSchema = z.object({
  organizationId: z.string(),
  experienceId: experienceIdSchema.optional(),
  allowed: z.array(z.string()),
  capabilities: z.record(z.string(), entitlementDecisionSchema),
});

export type EntitlementDecisionReason = z.infer<typeof entitlementDecisionReasonSchema>;
export type EntitlementDecision = z.infer<typeof entitlementDecisionSchema>;
export type EntitlementSnapshot = z.infer<typeof entitlementSnapshotSchema>;

export type BillingCoupon = z.infer<typeof billingCouponSchema>;
export type CreateAdminSubscriptionInput = z.infer<typeof createAdminSubscriptionInputSchema>;
/** @deprecated Migration API until #167; docs/agents/test-plan-migration.md. */
export type SetAdminBillingExemptInput = z.infer<typeof setAdminBillingExemptInputSchema>;
export type SetAdminAllowCardlessTrialInput = z.infer<typeof setAdminAllowCardlessTrialInputSchema>;
export type AdminOrganizationBillingRow = z.infer<typeof adminOrganizationBillingRowSchema>;
