import {
  BaseModule,
  type ModuleServicesContext,
  type ModuleTRPCContext,
} from "@m5kdev/backend/base/base.module";
import type { BillingModule } from "@m5kdev/backend/modules/billing/billing.module";
import { ReferenceService } from "./reference.service";
import { createReferenceTRPC } from "./reference.trpc";

type Dependencies = { billing: BillingModule };
type Services = { reference: ReferenceService };
export class ReferenceModule extends BaseModule<
  Dependencies,
  {},
  Record<string, never>,
  Services,
  { reference: ReturnType<typeof createReferenceTRPC> }
> {
  readonly id = "reference";
  override readonly dependsOn = ["billing"] as const;
  override services({ deps }: ModuleServicesContext<Dependencies, Record<string, never>>) {
    return { reference: new ReferenceService(deps.billing.services.billing) };
  }
  override trpc(context: ModuleTRPCContext<Dependencies, Services>) {
    return { reference: createReferenceTRPC(context.trpc, context.services.reference) };
  }
}
