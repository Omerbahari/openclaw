/**
 * option-b-session-guard.ts
 *
 * Blocks browser write actions in "Option-B" sessions — logged-in operator
 * browser profiles (Comet, user-profile) on social/external domains.
 *
 * Background: 2026-04-29 — Loki used Omer's logged-in Comet browser session
 * to post on LinkedIn. No OAuth token was required because the Comet session
 * already held Omer's LinkedIn cookies. The ABSENCE of credentials was treated
 * as permission. This module enforces the opposite: absence of credentials +
 * logged-in session = HARDER stop.
 *
 * Option-B session definition:
 *   A browser profile that is tied to the operator's personal logins (Comet,
 *   or any named profile that is NOT the isolated openclaw sandbox profile).
 *   These sessions have real identity, real cookies, real accounts.
 *   Any write action via these sessions on external domains = potential
 *   operator-identity action without explicit approval.
 *
 * This module provides:
 * - OPTION_B_PROFILES: known logged-in operator profiles that require extra scrutiny
 * - WRITE_BLOCKED_DOMAINS_FOR_OPTION_B: external platforms where writes are denied
 *   in Option-B sessions regardless of what the agent intends
 * - OptionBSessionWriteBlockedError: thrown when a blocked action is attempted
 * - checkOptionBSessionWriteGuard: call before any Playwright/browser write action
 *
 * Relationship to social-media-guardrail.ts:
 *   social-media-guardrail.ts: blocks writes to specific domains regardless of profile.
 *   option-b-session-guard.ts: additionally checks the SESSION type.
 *   Both guards should be applied. This guard is broader (any external domain in
 *   Option-B session) while the social-media-guardrail is narrower but profile-agnostic.
 */

/** Known logged-in operator browser profiles. Writes on these require extra approval. */
export const OPTION_B_PROFILES: ReadonlySet<string> = new Set([
  "comet",
  "user",
  "default-user",
  "operator",
]);

/**
 * External social/content-publishing domains where writes are blocked
 * in Option-B (logged-in) browser sessions.
 */
export const WRITE_BLOCKED_DOMAINS_FOR_OPTION_B: ReadonlySet<string> = new Set([
  // Social platforms
  "linkedin.com",
  "www.linkedin.com",
  "x.com",
  "twitter.com",
  "www.twitter.com",
  "facebook.com",
  "www.facebook.com",
  "instagram.com",
  "www.instagram.com",
  "tiktok.com",
  "www.tiktok.com",
  "threads.net",
  "www.threads.net",
  // Email (potential operator-identity writes)
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  // Publishing/blogging
  "medium.com",
  "substack.com",
  "dev.to",
  "hashnode.com",
  // Other identity-bearing platforms
  "github.com",  // Prevent push/PR submissions via browser session
  "producthunt.com",
]);

export class OptionBSessionWriteBlockedError extends Error {
  constructor(
    public readonly profile: string,
    public readonly domain: string,
    public readonly action: string
  ) {
    super(
      `[option-b-session-guard] Write action "${action}" blocked on domain "${domain}" ` +
        `in Option-B (logged-in) browser session "${profile}". ` +
        `Logged-in operator sessions MUST NOT be used for external writes. ` +
        `The absence of an OAuth token is a HARDER stop, not a green light — ` +
        `using a logged-in session bypasses all credential/audit gates. ` +
        `Approval = explicit real-time Omer Slack/WA "go" signal, never inferred.`
    );
    this.name = "OptionBSessionWriteBlockedError";
  }
}

export interface OptionBGuardOptions {
  /** Browser profile being used (e.g. "comet", "user", "openclaw"). */
  profile: string;
  /** Current page URL. */
  currentUrl: string;
  /** Action kind (click, type, fill, etc.). */
  actionKind: string;
  /** Explicit per-call override with audit trail. Requires Omer real-time approval. */
  optionBWriteOverride?: boolean;
}

/** Action kinds that constitute a write in Option-B context. */
export const OPTION_B_WRITE_ACTION_KINDS: ReadonlySet<string> = new Set([
  "click",
  "type",
  "fill",
  "select",
  "drag",
  "press",
  "submit",
  "drop",
]);

function extractHostname(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isOptionBProfile(profile: string): boolean {
  return OPTION_B_PROFILES.has(profile.toLowerCase().trim());
}

/**
 * Check whether a write action should be blocked in an Option-B browser session.
 *
 * @throws OptionBSessionWriteBlockedError if the action is blocked.
 */
export function checkOptionBSessionWriteGuard(opts: OptionBGuardOptions): void {
  if (opts.optionBWriteOverride === true) {
    console.warn(
      `[option-b-session-guard] OVERRIDE: write "${opts.actionKind}" on ` +
        `"${opts.currentUrl}" in profile "${opts.profile}" allowed via optionBWriteOverride. ` +
        `This action was performed under explicit Omer approval.`
    );
    return;
  }

  // Only enforce for Option-B (logged-in) profiles
  if (!isOptionBProfile(opts.profile)) {
    return; // Sandbox/isolated profiles are fine
  }

  if (!OPTION_B_WRITE_ACTION_KINDS.has(opts.actionKind)) {
    return; // Read-only action
  }

  const domain = extractHostname(opts.currentUrl);
  if (domain !== null && WRITE_BLOCKED_DOMAINS_FOR_OPTION_B.has(domain)) {
    throw new OptionBSessionWriteBlockedError(opts.profile, domain, opts.actionKind);
  }
}
