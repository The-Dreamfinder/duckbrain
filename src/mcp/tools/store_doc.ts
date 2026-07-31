/**
 * Store Document MCP Tool
 *
 * Stores a durable text document at /projects/<project>/docs/<slug>.
 * Thin wrapper over `remember`: validates the path segments, builds the key
 * and the { kind: "doc", title, format } attributes server-side, and delegates
 * storage. Overwrite-forward semantics are identical to remember (same key
 * supersedes; history lives in the namespace git repo).
 */

import { z } from "zod";
import { rememberTool } from "./remember";
import {
  docSegmentSchema,
  buildDocKey,
  buildDocAttributes,
  DOC_DOMAIN,
} from "./doc_common";

/**
 * Input schema for store_doc tool
 */
const StoreDocInputSchema = z.object({
  /** Project slug (kebab-case) — the <project> in /projects/<project>/docs/<slug> */
  project: docSegmentSchema("project").describe(
    'Project slug (kebab-case), e.g. "homelab"',
  ),
  /** Document slug (kebab-case), stable per document */
  slug: docSegmentSchema("slug").describe(
    "Document slug (kebab-case), stable per document",
  ),
  /** Document text (markdown or plain) */
  content: z
    .string()
    .describe(
      "Document text; storing the same project+slug overwrites forward",
    ),
  /** Human-readable title (defaults to the slug) */
  title: z
    .string()
    .optional()
    .describe("Human-readable title (defaults to the slug)"),
  /** Content format (defaults to "markdown") */
  format: z
    .string()
    .optional()
    .describe('Content format (defaults to "markdown")'),
});

/**
 * Output schema for store_doc tool (mirrors remember's hybrid response)
 */
interface StoreDocOutput {
  success: boolean;
  id?: string;
  key?: string;
  partition?: string;
  author?: string;
  error?: string;
}

/**
 * Store document tool handler
 *
 * @param input - Tool input parameters
 * @returns Hybrid response with id, key, partition, author
 */
export async function storeDocTool(input: unknown): Promise<StoreDocOutput> {
  const parseResult = StoreDocInputSchema.safeParse(input);
  if (!parseResult.success) {
    return {
      success: false,
      error: `Invalid input: ${(parseResult.error as any).issues.map((i: any) => i.message).join("; ")}`,
    };
  }

  const { project, slug, content, title, format } = parseResult.data;

  return rememberTool({
    key: buildDocKey(project, slug),
    domain: DOC_DOMAIN,
    attributes: buildDocAttributes({ slug, title, format }),
    embedding_text: content,
  });
}

/**
 * MCP tool registration
 */
export const storeDocToolDef = {
  name: "store_doc",
  title: "Store Document",
  description:
    "Store or overwrite a durable text document at /projects/<project>/docs/<slug> (domain concept, kind doc). Overwrite-forward: re-storing the same project+slug supersedes it; history lives in the namespace git repo.",
  inputSchema: StoreDocInputSchema,
  handler: storeDocTool,
};

// Export for direct usage
export { StoreDocInputSchema };
