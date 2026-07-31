/**
 * Document tools tests (store_doc, get_doc, list_docs).
 *
 * The tools are thin, validated wrappers over remember/recall/list_keys, so the
 * delegates are mocked to assert key/attribute construction and output reshaping
 * deterministically. Real end-to-end storage is exercised by the inspector CLI
 * roundtrip in the deployment verification, not here.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./remember", () => ({
  rememberTool: vi.fn(async (input: any) => ({
    success: true,
    id: "mock-id",
    key: input.key,
    partition: "concept/2026-07/",
    author: "firelink@roundtablehold.local",
  })),
}));
vi.mock("./recall", () => ({
  recallTool: vi.fn(async () => ({ memories: [], count: 0 })),
}));
vi.mock("./list_keys", () => ({
  listKeysTool: vi.fn(async () => ({
    keys: [],
    hasMore: false,
    nextOffset: null,
    prefixes: {},
  })),
}));

import { rememberTool } from "./remember";
import { recallTool } from "./recall";
import { listKeysTool } from "./list_keys";
import { storeDocTool } from "./store_doc";
import { getDocTool } from "./get_doc";
import { listDocsTool } from "./list_docs";
import {
  buildDocKey,
  buildDocsPrefix,
  buildDocAttributes,
  isValidDocSegment,
  DOC_FETCH_LIMIT,
} from "./doc_common";

const rememberMock = vi.mocked(rememberTool);
const recallMock = vi.mocked(recallTool);
const listKeysMock = vi.mocked(listKeysTool);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("doc_common helpers", () => {
  it("builds the canonical doc key", () => {
    expect(buildDocKey("homelab", "deploy-notes")).toBe(
      "/projects/homelab/docs/deploy-notes",
    );
  });

  it("builds the docs index prefix", () => {
    expect(buildDocsPrefix("homelab")).toBe("/projects/homelab/docs/");
  });

  it("merges doc attributes with defaults (title→slug, format→markdown)", () => {
    expect(buildDocAttributes({ slug: "my-doc" })).toEqual({
      kind: "doc",
      title: "my-doc",
      format: "markdown",
    });
  });

  it("merges provided title and format", () => {
    expect(
      buildDocAttributes({ slug: "my-doc", title: "My Doc", format: "html" }),
    ).toEqual({
      kind: "doc",
      title: "My Doc",
      format: "html",
    });
  });

  it("defaults each attribute independently (title only / format only)", () => {
    expect(buildDocAttributes({ slug: "my-doc", title: "Only Title" })).toEqual(
      {
        kind: "doc",
        title: "Only Title",
        format: "markdown",
      },
    );
    expect(buildDocAttributes({ slug: "my-doc", format: "text" })).toEqual({
      kind: "doc",
      title: "my-doc",
      format: "text",
    });
  });

  it("accepts valid lowercase-hyphen segments", () => {
    for (const v of ["a", "my-doc", "doc-2", "a1-b2", "homelab"]) {
      expect(isValidDocSegment(v)).toBe(true);
    }
  });

  it("rejects non-kebab-case segments (incl. traversal chars)", () => {
    for (const v of [
      "My-Doc",
      "my_doc",
      "my doc",
      "-doc",
      "doc-",
      "my--doc",
      "",
      "my/doc",
      "..",
      "a.b",
    ]) {
      expect(isValidDocSegment(v)).toBe(false);
    }
  });
});

describe("store_doc", () => {
  it("delegates to remember with the doc key, concept domain, and merged attributes", async () => {
    const res = await storeDocTool({
      project: "homelab",
      slug: "deploy-notes",
      content: "hello world",
    });
    expect(rememberMock).toHaveBeenCalledTimes(1);
    expect(rememberMock).toHaveBeenCalledWith({
      key: "/projects/homelab/docs/deploy-notes",
      domain: "concept",
      attributes: { kind: "doc", title: "deploy-notes", format: "markdown" },
      embedding_text: "hello world",
    });
    expect(res).toEqual({
      success: true,
      id: "mock-id",
      key: "/projects/homelab/docs/deploy-notes",
      partition: "concept/2026-07/",
      author: "firelink@roundtablehold.local",
    });
  });

  it("passes through provided title and format", async () => {
    await storeDocTool({
      project: "homelab",
      slug: "spec",
      content: "x",
      title: "The Spec",
      format: "html",
    });
    expect(rememberMock).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: { kind: "doc", title: "The Spec", format: "html" },
      }),
    );
  });

  it("rejects an invalid project and does not write", async () => {
    const res = await storeDocTool({
      project: "Home_Lab",
      slug: "deploy-notes",
      content: "x",
    });
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/project/);
    expect(rememberMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid slug and does not write", async () => {
    const res = await storeDocTool({
      project: "homelab",
      slug: "Bad Slug",
      content: "x",
    });
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/slug/);
    expect(rememberMock).not.toHaveBeenCalled();
  });

  it("rejects missing content", async () => {
    const res = await storeDocTool({
      project: "homelab",
      slug: "deploy-notes",
    });
    expect(res.success).toBe(false);
    expect(rememberMock).not.toHaveBeenCalled();
  });

  it("rejects path-traversal segments on the write path and does not write", async () => {
    for (const bad of [
      { project: "..", slug: "x" },
      { project: "homelab", slug: "../secret" },
    ]) {
      rememberMock.mockClear();
      const res = await storeDocTool({ ...bad, content: "x" });
      expect(res.success).toBe(false);
      expect(rememberMock).not.toHaveBeenCalled();
    }
  });
});

describe("get_doc", () => {
  it("returns the doc when recall finds it", async () => {
    const memory = {
      id: "abc",
      key: "/projects/homelab/docs/deploy-notes",
      domain: "concept",
      timestamp: "2026-07-27T00:00:00.000Z",
      author: "firelink@roundtablehold.local",
      action: "add",
      embedding_text: "body",
      attributes: { kind: "doc", title: "deploy-notes", format: "markdown" },
    };
    recallMock.mockResolvedValueOnce({ memories: [memory], count: 1 });
    const res = await getDocTool({ project: "homelab", slug: "deploy-notes" });
    // must request the full history (recall defaults to limit 10, no newest-first order)
    expect(recallMock).toHaveBeenCalledWith({
      key: "/projects/homelab/docs/deploy-notes",
      limit: DOC_FETCH_LIMIT,
    });
    expect(res).toEqual({
      found: true,
      key: "/projects/homelab/docs/deploy-notes",
      doc: memory,
    });
  });

  it("returns the newest version when a key has multiple (overwrite-forward)", async () => {
    const base = {
      id: "1",
      key: "/projects/homelab/docs/x",
      domain: "concept",
      author: "a@b.c",
      action: "add",
      attributes: { kind: "doc" },
    };
    const older = {
      ...base,
      id: "old",
      timestamp: "2026-07-27T00:00:00.000Z",
      embedding_text: "old body",
    };
    const newer = {
      ...base,
      id: "new",
      timestamp: "2026-07-28T00:00:00.000Z",
      embedding_text: "new body",
    };
    // returned newest-last and newest-first to prove selection is by timestamp, not position
    for (const memories of [
      [older, newer],
      [newer, older],
    ]) {
      recallMock.mockResolvedValueOnce({ memories, count: 2 });
      const res = await getDocTool({ project: "homelab", slug: "x" });
      expect(res.doc?.id).toBe("new");
      expect(res.doc?.embedding_text).toBe("new body");
    }
  });

  it("reports not found when recall is empty", async () => {
    recallMock.mockResolvedValueOnce({ memories: [], count: 0 });
    const res = await getDocTool({ project: "homelab", slug: "missing" });
    expect(res).toEqual({
      found: false,
      key: "/projects/homelab/docs/missing",
      doc: undefined,
    });
  });

  it("surfaces a recall error", async () => {
    recallMock.mockResolvedValueOnce({ memories: [], count: 0, error: "boom" });
    const res = await getDocTool({ project: "homelab", slug: "x" });
    expect(res.found).toBe(false);
    expect(res.error).toBe("boom");
  });

  it("rejects an invalid slug and does not query", async () => {
    const res = await getDocTool({ project: "homelab", slug: "BAD" });
    expect(res.found).toBe(false);
    expect(res.error).toMatch(/slug/);
    expect(recallMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid or traversal project and does not query", async () => {
    for (const project of ["..", "Bad_Project"]) {
      recallMock.mockClear();
      const res = await getDocTool({ project, slug: "x" });
      expect(res.found).toBe(false);
      expect(res.error).toMatch(/project/);
      expect(recallMock).not.toHaveBeenCalled();
    }
  });
});

describe("list_docs", () => {
  it("lists doc keys under the project docs prefix", async () => {
    listKeysMock.mockResolvedValueOnce({
      keys: ["/projects/homelab/docs/a", "/projects/homelab/docs/b"],
      hasMore: false,
      nextOffset: null,
      prefixes: {},
    });
    const res = await listDocsTool({ project: "homelab" });
    expect(listKeysMock).toHaveBeenCalledWith({
      prefix: "/projects/homelab/docs/",
      limit: DOC_FETCH_LIMIT,
    });
    expect(res).toEqual({
      project: "homelab",
      docs: ["/projects/homelab/docs/a", "/projects/homelab/docs/b"],
      count: 2,
    });
  });

  it("filters out sibling stems that over-match the docs prefix", async () => {
    listKeysMock.mockResolvedValueOnce({
      keys: [
        "/projects/homelab/docs/a",
        "/projects/homelab/docs-archive/old",
        "/projects/homelab/docsomething",
        "/projects/homelab/docs/b",
      ],
      hasMore: false,
      nextOffset: null,
      prefixes: {},
    });
    const res = await listDocsTool({ project: "homelab" });
    expect(res.docs).toEqual([
      "/projects/homelab/docs/a",
      "/projects/homelab/docs/b",
    ]);
    expect(res.count).toBe(2);
  });

  it("surfaces a list_keys error", async () => {
    listKeysMock.mockResolvedValueOnce({
      keys: [],
      hasMore: false,
      nextOffset: null,
      prefixes: {},
      error: "boom",
    });
    const res = await listDocsTool({ project: "homelab" });
    expect(res.error).toBe("boom");
    expect(res.count).toBe(0);
  });

  it("rejects an invalid project and does not query", async () => {
    const res = await listDocsTool({ project: "Bad/Project" });
    expect(res.error).toMatch(/project/);
    expect(listKeysMock).not.toHaveBeenCalled();
  });
});
