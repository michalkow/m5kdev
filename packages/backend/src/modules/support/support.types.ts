import type { ResourceGrant } from "../../base/base.grants";
export interface SupportTranslationProvider {
  readonly id: string;
  readonly languages: readonly string[];
  /** One attempt only; honor AbortSignal. Support owns retries, usage reservation and publication. */
  translate(input: {
    text: string;
    sourceLocale: string;
    targetLocale: string;
    maxOutputCharacters: number;
    signal: AbortSignal;
  }): Promise<{ text: string }>;
  detect?(input: { text: string; signal: AbortSignal }): Promise<{ locale: string }>;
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
export interface SupportDocumentationSearch {
  index(input: {
    documents: readonly SupportDocumentationSource[];
    signal: AbortSignal;
  }): Promise<void>;
  search(input: {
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
  /** Return Markdown text with public documentation links from scoped tools and matching citations; Support owns retries and publication. */
  answer(input: {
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
