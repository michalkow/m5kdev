import {
  assertBundlesNameKnownCapabilities,
  composeCapabilities,
  type EntitlementCatalog,
} from "./billing.entitlements";
import { testPlanSchema } from "./billing.schema";
import type {
  ProductBundles,
  ResolvedStripePlans,
  StripePlan,
  StripePlanPrice,
  StripePlansConfig,
  TestPlan,
} from "./billing.types";

export const getEnvironmentPlans = (
  plansConfig: StripePlansConfig,
  environment = "sandbox"
): ResolvedStripePlans => {
  assertEntitlementCatalog({
    production: plansConfig.production,
    sandbox: plansConfig.sandbox,
    entitlements: plansConfig.entitlements,
    testPlans: plansConfig.testPlans,
    productBundles: plansConfig.productBundles,
  });
  const isProduction = environment === "production";
  const plans = isProduction ? plansConfig.production : plansConfig.sandbox;
  return {
    environment: isProduction ? "production" : "sandbox",
    plans,
    trialPlanName: plansConfig.trialPlanName ?? {},
    trialRequiresPaymentMethod: plansConfig.trialRequiresPaymentMethod ?? false,
    defaultCurrency: plansConfig.defaultCurrency,
    seatBilling: plansConfig.seatBilling ?? false,
    nonBillableRoleKeys: plansConfig.nonBillableRoleKeys ?? [],
    entitlements: plansConfig.entitlements,
    testPlans: plansConfig.testPlans,
    productBundles: plansConfig.productBundles,
    productionPlans: plansConfig.production,
    sandboxPlans: plansConfig.sandbox,
  };
};

export function assertEntitlementCatalog({
  plans,
  production,
  sandbox,
  entitlements,
  testPlans,
  productBundles,
}: {
  productBundles?: ProductBundles;
  testPlans?: readonly TestPlan[];
  plans?: readonly StripePlan[];
  production?: readonly StripePlan[];
  sandbox?: readonly StripePlan[];
  entitlements?: EntitlementCatalog;
}): void {
  if (entitlements) {
    composeCapabilities(entitlements.capabilities);
    assertBundlesNameKnownCapabilities(entitlements.capabilities, entitlements.bundles);
  }
  const bundles = entitlements?.bundles ?? {};
  if (productBundles !== undefined) {
    if (!productBundles || typeof productBundles !== "object" || Array.isArray(productBundles)) {
      throw new Error("Invalid product Bundle configuration");
    }
    for (const [product, names] of Object.entries(productBundles)) {
      if (!product.trim() || product !== product.trim() || !Array.isArray(names)) {
        throw new Error("Invalid product Bundle configuration");
      }
      for (const name of names) {
        if (typeof name !== "string" || !Object.hasOwn(bundles, name)) {
          throw new Error(`Product ${product} names unknown Bundle ${String(name)}`);
        }
      }
    }
  }
  const testNames = new Set<string>();
  for (const candidate of testPlans ?? []) {
    const parsed = testPlanSchema.safeParse(candidate);
    if (!parsed.success || parsed.data.name !== candidate.name) {
      throw new Error("Invalid Test plan configuration");
    }
    if (testNames.has(candidate.name)) throw new Error(`Duplicate Test plan ${candidate.name}`);
    testNames.add(candidate.name);
    for (const bundle of candidate.bundles) {
      if (!Object.hasOwn(bundles, bundle)) {
        throw new Error(`Test plan ${candidate.name} names unknown Bundle ${bundle}`);
      }
    }
  }
  const planLists = [plans, production, sandbox].filter(
    (list): list is readonly StripePlan[] => list != null
  );
  for (const list of planLists) {
    for (const plan of list) {
      for (const bundleName of plan.bundles ?? []) {
        if (!(bundleName in bundles)) {
          throw new Error(`Plan ${plan.name} names unknown Bundle ${bundleName}`);
        }
      }
    }
  }
}

export function capabilitiesOfPlan({
  plan,
  entitlements,
}: {
  plan: Pick<StripePlan, "bundles"> | undefined;
  entitlements?: EntitlementCatalog;
}): string[] {
  if (!plan || !entitlements) return [];
  const allowed = new Set<string>();
  for (const bundleName of plan.bundles ?? []) {
    for (const key of entitlements.bundles[bundleName] ?? []) {
      allowed.add(key);
    }
  }
  return [...allowed];
}

export function capabilitiesOfProduct({
  product,
  productBundles,
  entitlements,
}: {
  product: string | undefined;
  productBundles: ProductBundles | undefined;
  entitlements: EntitlementCatalog | undefined;
}): string[] | undefined {
  if (product === undefined || productBundles === undefined) return undefined;
  const bundles = Object.hasOwn(productBundles, product) ? productBundles[product] : [];
  return capabilitiesOfPlan({ plan: { bundles }, entitlements });
}

export const formatPlanAmount = ({
  unitAmount,
  currency,
}: {
  unitAmount: number;
  currency: string;
}): string => {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(unitAmount / 100);
};

export function listPlanPrices(plan: StripePlan): StripePlanPrice[] {
  return Object.values(plan.products).flatMap((product) => product.prices);
}

export function findPlanPrice({
  plan,
  priceId,
}: {
  plan: StripePlan;
  priceId: string;
}): StripePlanPrice | undefined {
  return listPlanPrices(plan).find((price) => price.priceId === priceId);
}

export function resolveTrialDays({
  plan,
  price,
  priceId,
  fallbackDays,
}: {
  plan: StripePlan;
  price?: StripePlanPrice;
  priceId?: string;
  fallbackDays?: number;
}): number | undefined {
  const resolvedPrice = price ?? (priceId != null ? findPlanPrice({ plan, priceId }) : undefined);
  if (resolvedPrice?.freeTrialDays != null) {
    return resolvedPrice.freeTrialDays > 0 ? resolvedPrice.freeTrialDays : undefined;
  }
  if (plan.freeTrial?.days != null) {
    return plan.freeTrial.days > 0 ? plan.freeTrial.days : undefined;
  }
  return fallbackDays != null && fallbackDays > 0 ? fallbackDays : undefined;
}

export function catalogCurrencyKeys(plans: readonly StripePlan[]): string[] {
  const keys = new Set<string>();
  for (const plan of plans) {
    for (const currency of Object.keys(plan.products)) {
      keys.add(currency);
    }
  }
  return [...keys];
}

export function findPlanByPriceId(
  plans: readonly StripePlan[],
  priceId: string
): StripePlan | undefined {
  return plans.find((plan) => listPlanPrices(plan).some((price) => price.priceId === priceId));
}

export function findPriceCurrency(plan: StripePlan, priceId: string): string | undefined {
  for (const [currency, product] of Object.entries(plan.products)) {
    if (product.prices.some((price) => price.priceId === priceId)) return currency;
  }
  return undefined;
}

export function findTrialPlan({
  plans,
  trialPlanName,
  currency,
}: {
  plans: readonly StripePlan[];
  trialPlanName: Record<string, string>;
  currency: string;
}): StripePlan | undefined {
  const name = trialPlanName[currency];
  if (!name) return undefined;
  return plans.find((plan) => plan.name === name);
}

export function findDefaultTrialPrice({
  plan,
  currency,
}: {
  plan: StripePlan;
  currency: string;
}): StripePlanPrice | undefined {
  const product = plan.products[currency];
  if (!product?.defaultPriceId) return undefined;
  return product.prices.find((price) => price.priceId === product.defaultPriceId);
}

export function listPlanSelectPrices({
  plan,
  currency,
  trialRequiresPaymentMethod,
  trialPriceId,
}: {
  plan: StripePlan;
  currency: string;
  trialRequiresPaymentMethod?: boolean;
  trialPriceId?: string | null;
}): StripePlanPrice[] {
  const product = plan.products[currency];
  if (!product) return [];
  if (trialRequiresPaymentMethod && product.defaultPriceId) {
    const picked = product.prices.find((price) => price.priceId === trialPriceId);
    const shownPriceId = picked?.priceId ?? product.defaultPriceId;
    return product.prices.filter((price) => price.priceId === shownPriceId);
  }
  return product.prices;
}

export function formatBillingInterval({
  interval,
  intervalCount,
}: {
  interval?: string | null;
  intervalCount?: number | null;
}): string {
  const count = intervalCount ?? 1;
  if (!interval) return "";
  if (count === 1 && interval === "month") return "Monthly";
  if (count === 1 && interval === "year") return "Yearly";
  if (count === 1 && interval === "week") return "Weekly";
  if (count === 1 && interval === "day") return "Daily";
  if (interval === "month" && count === 3) return "Every 3 months";
  return `Every ${count} ${interval}${count === 1 ? "" : "s"}`;
}
