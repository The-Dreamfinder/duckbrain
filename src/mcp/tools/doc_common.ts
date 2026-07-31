/**
 * Shared helpers for the document tools (store_doc, get_doc, list_docs).
 *
 * Documents are memories under /projects/<project>/docs/<slug> — domain
 * `concept`, attributes { kind: "doc", title, format }, overwrite-forward.
 * Both path segments are validated as lowercase-hyphen (kebab-case) slugs,
 * which also blocks path traversal (no '/', '.', or uppercase).
 */

import { z } from "zod";

/** kebab-case: lowercase letters/digits in hyphen-separated groups, no leading/trailing/double hyphen */
export const DOC_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Domain used for all document memories */
export const DOC_DOMAIN = "concept" as const;

/**
 * Large limit used to retrieve the full result set from the delegated tools.
 * recall defaults to limit 10 and list_keys to 50, and the DB layer applies no
 * newest-first ordering on key/prefix lookups — so the doc tools fetch the whole
 * set and select (newest version) / filter (docs boundary) in-process.
 */
export const DOC_FETCH_LIMIT = 1_000_000;

/** True if a value is a valid lowercase-hyphen path segment */
export function isValidDocSegment(value: string): boolean {
  return DOC_SLUG_REGEX.test(value);
}

/**
 * Zod field enforcing a lowercase-hyphen segment with a clear, labeled error.
 * @param label - segment name used in the error message (e.g. 'project', 'slug')
 */
export function docSegmentSchema(label: string) {
  return z
    .string()
    .regex(
      DOC_SLUG_REGEX,
      `Invalid ${label}: must be lowercase-hyphen (kebab-case) — lowercase letters, digits, and single hyphens (e.g. "my-doc")`,
    );
}

/** Build the canonical document key: /projects/<project>/docs/<slug> */
export function buildDocKey(project: string, slug: string): string {
  return `/projects/${project}/docs/${slug}`;
}

/** Build the docs index prefix for a project: /projects/<project>/docs/ */
export function buildDocsPrefix(project: string): string {
  return `/projects/${project}/docs/`;
}

/**
 * Server-side attribute merge for a document memory.
 * `kind` is fixed to "doc"; title defaults to the slug and format to "markdown".
 */
export function buildDocAttributes(params: {
  slug: string;
  title?: string;
  format?: string;
}): Record<string, unknown> {
  return {
    kind: "doc",
    title: params.title ?? params.slug,
    format: params.format ?? "markdown",
  };
}
