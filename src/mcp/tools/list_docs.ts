/**
 * List Documents MCP Tool
 *
 * Lists the document keys under /projects/<project>/docs/ — the docs index.
 * Thin wrapper over `list_keys` (prefix query). Read-only.
 */

import { z } from "zod";
import { listKeysTool } from "./list_keys";
import {
  docSegmentSchema,
  buildDocsPrefix,
  DOC_FETCH_LIMIT,
} from "./doc_common";

/**
 * Input schema for list_docs tool
 */
const ListDocsInputSchema = z.object({
  /** Project slug (kebab-case) */
  project: docSegmentSchema("project").describe(
    'Project slug (kebab-case), e.g. "homelab"',
  ),
});

/**
 * Output schema for list_docs tool
 */
interface ListDocsOutput {
  project: string;
  docs: string[];
  count: number;
  error?: string;
}

/**
 * List documents tool handler
 *
 * @param input - Tool input parameters
 * @returns The document keys under the project's docs prefix
 */
export async function listDocsTool(input: unknown): Promise<ListDocsOutput> {
  const parseResult = ListDocsInputSchema.safeParse(input);
  if (!parseResult.success) {
    return {
      project: "",
      docs: [],
      count: 0,
      error: `Invalid input: ${(parseResult.error as any).issues.map((i: any) => i.message).join("; ")}`,
    };
  }

  const { project } = parseResult.data;
  const prefix = buildDocsPrefix(project);

  // Fetch the full set (list_keys defaults to limit 50).
  const result = await listKeysTool({ prefix, limit: DOC_FETCH_LIMIT });
  if (result.error) {
    return { project, docs: [], count: 0, error: result.error };
  }

  // list_keys strips the trailing slash before its LIKE, so it can over-match
  // sibling stems (e.g. /docs-archive/). Enforce the /docs/ boundary here.
  const docs = result.keys.filter((k) => k.startsWith(prefix));
  return { project, docs, count: docs.length };
}

/**
 * MCP tool registration
 */
export const listDocsToolDef = {
  name: "list_docs",
  title: "List Documents",
  description:
    "List the document keys under /projects/<project>/docs/ (the docs index). Read-only.",
  inputSchema: ListDocsInputSchema,
  handler: listDocsTool,
};

// Export for direct usage
export { ListDocsInputSchema };
