import {
  activeSubscriptionSchema,
  adminProductAccessSchema,
  applyAdminCouponInputSchema,
  billingAdminListInputSchema,
  billingAdminListOutputSchema,
  billingCouponListOutputSchema,
  cancelAdminSubscriptionInputSchema,
  createAdminSubscriptionInputSchema,
  entitlementSnapshotSchema,
  organizationAccessSchema,
  organizationIdInputSchema,
  setAdminAllowCardlessTrialInputSchema,
  setAdminBillingExemptInputSchema,
  setAdminTestPlanInputSchema,
  setOrganizationCurrencyInputSchema,
  testPlanSchema,
} from "@m5kdev/commons/modules/billing/billing.schema";
import { z } from "zod";
import { handleTRPCResult, type TRPCMethods } from "../../utils/trpc";
import { checkoutStartInputSchema } from "./billing.checkout";
import { portalStartInputSchema } from "./billing.portal";
import type { BillingService } from "./billing.service";

export function createBillingTRPC(
  { router, organizationProcedure, adminProcedure }: TRPCMethods,
  billingService: BillingService
) {
  return router({
    startPortal: organizationProcedure
      .input(portalStartInputSchema)
      .output(z.object({ url: z.url() }))
      .mutation(async ({ input, ctx }) =>
        handleTRPCResult(await billingService.startPortal(input, ctx))
      ),

    startCheckout: organizationProcedure
      .input(checkoutStartInputSchema)
      .output(z.object({ url: z.url() }))
      .mutation(async ({ input, ctx }) =>
        handleTRPCResult(await billingService.startCheckout(input, ctx))
      ),

    getActiveSubscription: organizationProcedure
      .output(activeSubscriptionSchema.nullable())
      .query(async ({ ctx }) => {
        return handleTRPCResult(await billingService.getActiveSubscription(ctx));
      }),

    getOrganizationAccess: organizationProcedure
      .output(organizationAccessSchema)
      .query(async ({ ctx }) =>
        handleTRPCResult(await billingService.getOrganizationAccess(undefined, ctx))
      ),

    getAdminProductAccess: adminProcedure
      .input(organizationIdInputSchema)
      .output(adminProductAccessSchema)
      .query(async ({ input, ctx }) =>
        handleTRPCResult(await billingService.getAdminProductAccess(input, ctx))
      ),

    listAdminTestPlans: adminProcedure
      .output(z.array(testPlanSchema))
      .query(async ({ ctx }) =>
        handleTRPCResult(await billingService.listAdminTestPlans(undefined, ctx))
      ),

    setAdminTestPlan: adminProcedure
      .input(setAdminTestPlanInputSchema)
      .output(organizationAccessSchema)
      .mutation(async ({ input, ctx }) =>
        handleTRPCResult(await billingService.setAdminTestPlan(input, ctx))
      ),

    getEntitlements: organizationProcedure
      .output(entitlementSnapshotSchema)
      .query(async ({ ctx }) => {
        return handleTRPCResult(await billingService.snapshot(ctx));
      }),

    getTrialPriceId: organizationProcedure.output(z.string().nullable()).query(async ({ ctx }) => {
      return handleTRPCResult(await billingService.getTrialPriceId(ctx));
    }),

    listInvoices: organizationProcedure.query(async ({ ctx }) => {
      return handleTRPCResult(await billingService.listInvoices(ctx));
    }),

    listAdminOrganizationBilling: adminProcedure
      .input(billingAdminListInputSchema)
      .output(billingAdminListOutputSchema)
      .query(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.listAdminOrganizationBilling(input, ctx));
      }),

    listAdminCoupons: adminProcedure
      .output(billingCouponListOutputSchema)
      .query(async ({ ctx }) => {
        return handleTRPCResult(await billingService.listAdminCoupons(undefined, ctx));
      }),

    createAdminCustomer: adminProcedure
      .input(organizationIdInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.createAdminCustomer(input, ctx));
      }),

    setAdminOrganizationCurrency: adminProcedure
      .input(setOrganizationCurrencyInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.setAdminOrganizationCurrency(input, ctx));
      }),

    /** @deprecated Migration API retained until #167; docs/agents/test-plan-migration.md. */
    setAdminBillingExempt: adminProcedure
      .input(setAdminBillingExemptInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.setAdminBillingExempt(input, ctx));
      }),

    setAdminAllowCardlessTrial: adminProcedure
      .input(setAdminAllowCardlessTrialInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.setAdminAllowCardlessTrial(input, ctx));
      }),

    createAdminSubscription: adminProcedure
      .input(createAdminSubscriptionInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.createAdminSubscription(input, ctx));
      }),

    applyAdminCoupon: adminProcedure
      .input(applyAdminCouponInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.applyAdminCoupon(input, ctx));
      }),

    removeAdminCoupon: adminProcedure
      .input(organizationIdInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.removeAdminCoupon(input, ctx));
      }),

    cancelAdminSubscription: adminProcedure
      .input(cancelAdminSubscriptionInputSchema)
      .mutation(async ({ input, ctx }) => {
        return handleTRPCResult(await billingService.cancelAdminSubscription(input, ctx));
      }),
  });
}
