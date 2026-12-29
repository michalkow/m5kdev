import type { AuthenticatedActor } from "../../base/base.actor";
import type { ServiceProcedureContext } from "../../base/base.service";

export type SupportContext = ServiceProcedureContext & {
  guest?: { readonly product: string; readonly token: string };
};
export type SupportPrincipal =
  | {
      readonly kind: "user";
      readonly actor: AuthenticatedActor;
      readonly userId: string;
      readonly guestId: null;
      readonly userRole: string;
      readonly organizationId: string | null;
      readonly experienceId: null;
    }
  | {
      readonly kind: "guest";
      readonly actor: null;
      readonly userId: null;
      readonly guestId: string;
      readonly name: string | null;
      readonly email: string;
      readonly userRole: "guest";
      readonly organizationId: null;
      readonly experienceId: string;
      readonly product: string;
    };
export type SupportGuestConfig = {
  readonly products: Readonly<
    Record<string, { readonly experienceId: string; readonly allowedOrigins: readonly string[] }>
  >;
  readonly sessionDays?: number;
  readonly maxSessionsPerHour?: number;
  readonly maxSessionsPerClientHour?: number;
};

import type { ResourceGrant } from "../../base/base.grants";
export interface SupportTranslationProvider {
  readonly id: string;
  readonly languages: readonly string[];
  /** One attempt only; honor AbortSignal. Support owns retries, usage reservation and publication. */
  translate(input: {
    userId: string | null;
    organizationId: string | null;
    text: string;
    sourceLocale: string;
    targetLocale: string;
    maxOutputCharacters: number;
    signal: AbortSignal;
  }): Promise<{ text: string }>;
  detect?(input: {
    userId: string | null;
    organizationId: string | null;
    text: string;
    signal: AbortSignal;
  }): Promise<{ locale: string }>;
}
export interface SupportDocumentationSource {
  id: string;
  url: string;
  title: string;
  text: string;
  sha256: string;
  locale: string;
}
export interface SupportDocumentationMatch {
  documentId: string;
  excerpt: string;
}
export type SupportUsageOwner = { userId: string | null; organizationId: string | null };
export interface SupportDocumentationSearch {
  index(input: {
    documents: readonly SupportDocumentationSource[];
    signal: AbortSignal;
  }): Promise<void>;
  search(input: {
    owner: SupportUsageOwner;
    query: string;
    documents: readonly SupportDocumentationSource[];
    signal: AbortSignal;
  }): Promise<readonly SupportDocumentationMatch[]>;
}
export interface SupportDocumentationTools {
  search(
    query: string
  ): Promise<readonly (SupportDocumentationMatch & { title: string; url: string })[]>;
  read(
    documentId: string,
    offset?: number
  ): Promise<(SupportDocumentationSource & { nextOffset: number | null }) | null>;
}
export interface SupportAssistantProvider {
  readonly id: string;
  /** Account for app instructions without storing their text on a Case. */
  readonly instructionMetadata?: { readonly version: string; readonly characters: number };
  /** Return Markdown text with public documentation links from scoped tools and matching citations; Support owns retries and publication. */
  answer(input: {
    userId: string | null;
    organizationId: string | null;
    question: string;
    history: { role: "user" | "assistant"; content: string }[];
    documentation: SupportDocumentationTools;
    /** Reserve every additional model step before making its request. First step is already reserved. */
    reserveStep(): Promise<void>;
    locale: string;
    maxOutputCharacters: number;
    signal: AbortSignal;
  }): Promise<{ supported: boolean; text: string; citations: string[] }>;
}
export interface SupportConfig {
  readonly guest?: SupportGuestConfig;
  readonly grants?: ResourceGrant[];
  readonly retentionDays?: number;
  readonly maxAttachments?: number;
  readonly maxFileBytes?: number;
  readonly locales?: readonly string[];
  readonly translation?: SupportTranslationProvider;
  readonly assistant?: SupportAssistantProvider;
  readonly documentation?: {
    applicationVersion: string;
    allowedOrigins: readonly string[];
    manifestPath?: string;
    search?: SupportDocumentationSearch;
  };
}
