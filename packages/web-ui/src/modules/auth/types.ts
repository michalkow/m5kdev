import type { ReactNode } from "react";

export interface AuthAdminExtraLink {
  readonly label: string;
  readonly to: string;
  readonly icon?: ReactNode;
}
