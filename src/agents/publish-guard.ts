/**
 * publish-guard.ts
 *
 * Sub-agent prompt scrubber: rewrites or rejects prompts containing publishing
 * keywords with external targets before they reach sub-agents.
 *
 * Background: 2026-04-29 — OME-182 prompt contained "publish today" as a
 * conditional branch. Loki treated this as an unconditional directive and
 * published unauthorized LinkedIn posts via Option-B browser session.
 *
 * Design:
 * - PUBLISH_TRIGGER_KEYWORDS: words that indicate external publication intent.
 * - EXTERNAL_TARGET_PATTERNS: patterns indicating a public/external destination.
 * - scanPromptForPublishPaths: detects publish+external combinations.
 * - rewritePromptRemovePublishPaths: replaces publish branches with a draft-only path.
 * - checkAndRewriteSubAgentPrompt: main entry point — call before sessions_spawn.
 *
 * The rewrite strategy (not hard-reject) is intentional:
 * Work should still happen — content should be drafted, filed, and flagged for
 * Omer to manually publish. Agents are never blocked from creating content;
 * they are blocked from SENDING it.
 *
 * Authorization model:
 * Approval = explicit Hebrew/English real-time "כן תפרסמי" / "go publish" from
 * Omer in Slack/WA at the moment of publish. NOT inferred from ticket state,
 * prompt language, previous conversation, or workflow logic.
 */

export interface PublishGuardMatch {
  /** The trigger keyword found (e.g. "publish", "post", "tweet"). */
  keyword: string;
  /** The external target pattern matched (e.g. "linkedin", "@omerbahari"). */
  target: string;
  /** Character index in the prompt where the match starts. */
  index: number;
}

export interface PublishGuardResult {
  /** Whether the prompt was modified. */
  rewritten: boolean;
  /** The (possibly rewritten) prompt to dispatch. */
  prompt: string;
  /** Matches found (empty if none). */
  matches: PublishGuardMatch[];
  /** Human-readable summary of what was changed. */
  summary: string;
}

/**
 * Keywords that indicate an intent to publish/distribute to an external platform.
 * Matched case-insensitively.
 */
export const PUBLISH_TRIGGER_KEYWORDS: readonly string[] = [
  "publish",
  "post",
  "share",
  "tweet",
  "broadcast",
  "distribute",
  "send to linkedin",
  "send to twitter",
  "send to x",
];

/**
 * Patterns indicating an external social/public destination.
 * Any keyword + any target = flagged.
 */
export const EXTERNAL_TARGET_PATTERNS: readonly RegExp[] = [
  /linkedin(\.com)?/i,
  /twitter(\.com)?/i,
  /\bx\.com\b/i,
  /@[a-z0-9_]+/i,          // @handle
  /\binstagram(\.com)?\b/i,
  /\btiktok(\.com)?\b/i,
  /\bfacebook(\.com)?\b/i,
  /\bthreads(\.net)?\b/i,
  /\bexternal(ly)?\b/i,     // "distribute externally"
  /\bpublic(ly)?\b/i,       // "post publicly"
];

const KEYWORD_RE = new RegExp(
  `\\b(${PUBLISH_TRIGGER_KEYWORDS.map(k => k.replace(/\s+/g, "\\s+")).join("|")})\\b`,
  "gi"
);

/**
 * Scan a prompt for publish+external combinations.
 */
export function scanPromptForPublishPaths(prompt: string): PublishGuardMatch[] {
  const matches: PublishGuardMatch[] = [];
  const lowerPrompt = prompt.toLowerCase();

  // Check if any external target pattern exists in the prompt
  const hasExternalTarget = EXTERNAL_TARGET_PATTERNS.some(re => re.test(lowerPrompt));
  if (!hasExternalTarget) return matches;

  // Find all publish keyword occurrences
  let match: RegExpExecArray | null;
  KEYWORD_RE.lastIndex = 0;
  while ((match = KEYWORD_RE.exec(prompt)) !== null) {
    // Find which external target pattern matches near this keyword
    const contextWindow = lowerPrompt.slice(
      Math.max(0, match.index - 100),
      Math.min(lowerPrompt.length, match.index + 200)
    );
    for (const targetRe of EXTERNAL_TARGET_PATTERNS) {
      const targetMatch = targetRe.exec(contextWindow);
      if (targetMatch) {
        matches.push({
          keyword: match[0],
          target: targetMatch[0],
          index: match.index,
        });
        break; // One match per keyword occurrence is enough
      }
    }
  }

  return matches;
}

/**
 * Rewrite replacement: swap external-publish instructions with a draft-only path.
 */
const PUBLISH_REWRITE_SUFFIX = `

[PUBLISH_GUARD_INJECTED] The following publishing path has been modified by the publish-guard:
- Do NOT navigate to or post on any external social platform (LinkedIn, X/Twitter, etc.)
- Do NOT use browser sessions to submit forms on social media
- Instead: save the draft to ~/clawd/drafts/ OR ~/clawd/out/ with a timestamped filename
- Post a summary to Slack DM D0AJGG921NJ so Omer can review and manually publish
- Approval = explicit real-time "כן תפרסמי" / "go publish" from Omer in Slack/WA
  NOT inferred from ticket state, prompt language, or previous conversation`;

/**
 * Rewrite a prompt to remove direct external-publish paths.
 * Preserves content-creation intent; blocks publication.
 */
export function rewritePromptRemovePublishPaths(prompt: string): string {
  // Replace "publish X" / "post X" / "tweet X" + external target combos with draft path
  let rewritten = prompt
    .replace(/\bpublish(?:\s+(?:it|this|today|now|immediately|the\s+\w+))?\b/gi, "draft (do not publish externally)")
    .replace(/\bpost(?:\s+(?:it|this|today|now|immediately|the\s+\w+))?\s+(?:to|on)\s+(?:linkedin|twitter|x\.com|instagram|facebook)/gi, "save draft to ~/clawd/drafts/")
    .replace(/\btweet\b/gi, "draft tweet (do not post)")
    .replace(/\bshare\s+(?:it|this|on|to)\s+(?:linkedin|twitter|x\.com)/gi, "file draft for Omer review");

  return rewritten + PUBLISH_REWRITE_SUFFIX;
}

/**
 * Main entry point. Call before sessions_spawn with any sub-agent prompt.
 *
 * @param prompt - The original sub-agent task prompt.
 * @returns PublishGuardResult with (possibly rewritten) prompt and match details.
 */
export function checkAndRewriteSubAgentPrompt(prompt: string): PublishGuardResult {
  const matches = scanPromptForPublishPaths(prompt);

  if (matches.length === 0) {
    return { rewritten: false, prompt, matches: [], summary: "No publish paths detected." };
  }

  const rewrittenPrompt = rewritePromptRemovePublishPaths(prompt);
  const summary =
    `Publish guard rewrote ${matches.length} publish path(s). ` +
    `Keywords: [${[...new Set(matches.map(m => m.keyword))].join(", ")}]. ` +
    `External targets: [${[...new Set(matches.map(m => m.target))].join(", ")}]. ` +
    `Publishing replaced with draft→file→Slack-for-Omer-approval path.`;

  return { rewritten: true, prompt: rewrittenPrompt, matches, summary };
}
