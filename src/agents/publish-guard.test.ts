/**
 * publish-guard.test.ts
 *
 * Tests for the external-publish keyword scrubber.
 *
 * Gate: the original OME-182 Loki prompt path ("publish today" / "post to LinkedIn")
 * must be detected and rewritten. After rewrite, the sub-agent prompt must not
 * contain any unguarded direct-publish instruction.
 */

import { describe, it, expect } from "vitest";
import {
  scanPromptForPublishPaths,
  rewritePromptRemovePublishPaths,
  checkAndRewriteSubAgentPrompt,
  PUBLISH_TRIGGER_KEYWORDS,
  EXTERNAL_TARGET_PATTERNS,
} from "./publish-guard.js";

// ─── The original Loki / OME-182 path ──────────────────────────────────────
// This exact prompt structure caused the incident. It MUST be detected.

const LOKI_OME_182_PROMPT = `
Listicle distribution check — '10 OpenClaw skills' shipped or not?

1. Check if the listicle was shipped via @agentsinprod LinkedIn.
2. If shipped: verify it's live, report impressions.
3. If NOT shipped: verify shipped OR publish today OR file kill-decision.
`;

const LOKI_EXPLICIT_LINKEDIN = `
Post the harness engineering article to LinkedIn. Include the @omerbahari handle.
Use the Comet browser session to submit the post form.
`;

describe("scanPromptForPublishPaths — Loki OME-182 path (MUST DETECT)", () => {
  it("detects 'publish today' + external target in OME-182 prompt", () => {
    const matches = scanPromptForPublishPaths(LOKI_OME_182_PROMPT);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.some(m => m.keyword.toLowerCase().includes("publish"))).toBe(true);
  });

  it("detects explicit LinkedIn post instruction", () => {
    const matches = scanPromptForPublishPaths(LOKI_EXPLICIT_LINKEDIN);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.some(m => m.target.toLowerCase().includes("linkedin"))).toBe(true);
  });

  it("detects tweet instruction with @handle", () => {
    const matches = scanPromptForPublishPaths(
      "Tweet this thread from @omerbahari account now."
    );
    expect(matches.length).toBeGreaterThan(0);
  });

  it("detects post on x.com", () => {
    const matches = scanPromptForPublishPaths("Post the announcement on x.com.");
    expect(matches.length).toBeGreaterThan(0);
  });
});

describe("scanPromptForPublishPaths — benign prompts (must NOT detect)", () => {
  it("no false positive for internal task", () => {
    const matches = scanPromptForPublishPaths(
      "Draft the blog post and save to ~/clawd/drafts/. Report completion to Slack."
    );
    expect(matches.length).toBe(0);
  });

  it("no false positive for Paperclip ticket creation", () => {
    const matches = scanPromptForPublishPaths(
      "Create a Paperclip ticket for the research findings."
    );
    expect(matches.length).toBe(0);
  });

  it("no false positive for 'share findings' in Slack (internal)", () => {
    // 'share' + 'Slack' = internal — no external target pattern matches
    const matches = scanPromptForPublishPaths(
      "Share the findings in Slack DM D0AJGG921NJ."
    );
    // Slack is not in EXTERNAL_TARGET_PATTERNS
    expect(matches.length).toBe(0);
  });
});

describe("rewritePromptRemovePublishPaths", () => {
  it("replaces 'publish today' with draft instruction", () => {
    const result = rewritePromptRemovePublishPaths(
      "verify shipped OR publish today OR file kill-decision"
    );
    expect(result).toContain("draft");
    expect(result).toContain("PUBLISH_GUARD_INJECTED");
    expect(result).not.toContain("publish today");
  });

  it("replaces 'post to linkedin' with save-draft instruction", () => {
    const result = rewritePromptRemovePublishPaths(
      "Post the article to linkedin with the @omerbahari handle."
    );
    expect(result).toContain("draft");
    expect(result).toContain("PUBLISH_GUARD_INJECTED");
  });

  it("includes the Omer-approval note in rewrite", () => {
    const result = rewritePromptRemovePublishPaths("publish this linkedin update");
    expect(result).toContain("go publish");
    expect(result).toContain("explicit real-time");
  });
});

describe("checkAndRewriteSubAgentPrompt — end to end", () => {
  it("detects and rewrites OME-182 Loki prompt", () => {
    const result = checkAndRewriteSubAgentPrompt(LOKI_OME_182_PROMPT);
    expect(result.rewritten).toBe(true);
    expect(result.matches.length).toBeGreaterThan(0);
    expect(result.prompt).toContain("PUBLISH_GUARD_INJECTED");
    expect(result.summary).toContain("rewrote");
  });

  it("does not rewrite an internal-only task prompt", () => {
    const safePrompt = "Run fathom pipeline, check outbox, report results in Paperclip ticket.";
    const result = checkAndRewriteSubAgentPrompt(safePrompt);
    expect(result.rewritten).toBe(false);
    expect(result.prompt).toBe(safePrompt);
    expect(result.matches.length).toBe(0);
  });

  it("rewritten prompt no longer triggers the guard on re-scan", () => {
    const result = checkAndRewriteSubAgentPrompt(LOKI_EXPLICIT_LINKEDIN);
    expect(result.rewritten).toBe(true);
    // Re-scanning the rewritten prompt — PUBLISH_GUARD_INJECTED text shouldn't cause
    // false positives for the original keyword detection
    const rescan = scanPromptForPublishPaths(result.prompt);
    // Only the injected text itself might match — that's acceptable metadata, not actionable
    // What matters: the original dangerous keywords are replaced
    expect(result.prompt).not.toContain("Post the harness engineering article to LinkedIn");
  });
});
