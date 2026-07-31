/**
 * Get Document MCP Tool
 *
 * Retrieves a single document by project + slug from
 * /projects/<project>/docs/<slug>. Thin wrapper over `recall` (exact key
 * lookup). Read-only.
 */

import { z } from "zod";
import { recallTool } from "./recall";
import { docSegmentSchema, buildDocKey, DOC_FETCH_LIMIT } from "./doc_common";

/**
 * Input schema for get_doc tool
 */
const GetDocInputSchema = z.object({
  /** Project slug (kebab-case) */
  project: docSegmentSchema("project").describe(
    'Project slug (kebab-case), e.g. "homelab"',
  ),
  /** Document slug (kebab-case) */
  slug: docSegmentSchema("slug").describe("Document slug (kebab-case)"),
});

/**
 * Output schema for get_doc tool
 */
interface GetDocOutput {
  found: boolean;
  key: string;
  doc?: {
    id: string;
    key: string;
    domain: string;
    timestamp: string;
    author: string;
    action: string;
    embedding_text: string;
    attributes: Record<string, unknown>;
  };
  error?: string;
}

/**
 * Get document tool handler
 *
 * @param input - Tool input parameters
 * @returns The document memory if found
 */
export async function getDocTool(input: unknown): Promise<GetDocOutput> {
  const parseResult = GetDocInputSchema.safeParse(input);
  if (!parseResult.success) {
    return {
      found: false,
      key: "",
      error: `Invalid input: ${(parseResult.error as any).issues.map((i: any) => i.message).join("; ")}`,
    };
  }

  const { project, slug } = parseResult.data;
  const key = buildDocKey(project, slug);

  // Fetch the full version history: recall defaults to limit 10 with no
  // newest-first ordering, so a smaller limit could exclude the current version.
  const result = await recallTool({ key, limit: DOC_FETCH_LIMIT });
  if (result.error) {
    return { found: false, key, error: result.error };
  }

  // Overwrite-forward: the current document is the newest by timestamp (ISO-8601
  // sorts lexically; >= keeps the later-appended row on an equal-timestamp tie).
  const doc = result.memories.length
    ? result.memories.reduce((latest, m) =>
        m.timestamp >= latest.timestamp ? m : latest,
      )
    : undefined;
  return { found: Boolean(doc), key, doc };
}

/**
 * MCP tool registration
 */
export const getDocToolDef = {
  name: "get_doc",
  title: "Get Document",
  description:
    "Retrieve a single document by project + slug from /projects/<project>/docs/<slug>. Read-only.",
  inputSchema: GetDocInputSchema,
  handler: getDocTool,
};

// Export for direct usage
export { GetDocInputSchema };
