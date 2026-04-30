/**
 * social-media-guardrail.ts
 *
 * Domain-level deny-list for browser navigation and write actions on social
 * media platforms. Prevents agents from posting to external social platforms
 * using the operator's logged-in browser sessions (Option-B / Comet).
 *
 * Background: 2026-04-29 — Loki (CMO agent) published 2 unauthorized posts
 * to @omerbahari LinkedIn via Comet browser session. Root cause: no URL-level
 * restriction existed. This module adds that restriction.
 *
 * Design:
 * - BLOCKED_SOCIAL_WRITE_DOMAINS: domains where write actions are denied by default.
 * - WRITE_ACTIONS: browser action kinds that constitute a write.
 * - checkSocialMediaWriteGuard: call before any browser action.
 *   Throws SocialMediaWriteBlockedError if action+URL combination is blocked.
 * - Navigation (read-only) is permitted; write actions (type/fill/click/submit) are blocked.
 *
 * Override: pass { _socialWriteOverride: true } in action metadata to bypass
 * for explicitly approved per-call use. This creates an audit log entry.
 */

export class SocialMediaWriteBlockedError extends Error {
  constructor(
    public readonly domain: string,
    public readonly action: string,
    public readonly url: string
  ) {
    super(
      `[social-media-guardrail] Write action "${action}" blocked on domain "${domain}" (${url}). ` +
        `Browser-session writes to social platforms are denied by default. ` +
        `The absence of OAuth credentials is a HARDER stop, not a green light. ` +
        `To override for explicitly approved publishing, pass _socialWriteOverride: true ` +
        `and ensure Omer has given explicit real-time approval in Slack/WA.`
    );
    this.name = "SocialMediaWriteBlockedError";
  }
}

/**
 * Domains where browser write actions are blocked by default.
 * Read-only navigation (action=navigate) is still allowed for research.
 */
export const BLOCKED_SOCIAL_WRITE_DOMAINS: ReadonlySet<string> = new Set([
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
]);

/**
 * Browser action kinds that constitute a write/interaction.
 * Navigation is excluded (agents may read/research social content).
 */
export const BLOCKED_WRITE_ACTION_KINDS: ReadonlySet<string> = new Set([
  "click",
  "type",
  "fill",
  "select",
  "drag",
  "drop",
  "press",
  "submit",
]);

/**
 * Extract domain from a URL string. Returns null if URL is unparseable.
 */
export function extractDomain(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export interface SocialWriteGuardOptions {
  /** Current page URL (from browser context). */
  currentUrl: string;
  /** Action kind being performed. */
  actionKind: string;
  /** Explicit per-call override. Requires real-time Omer approval. */
  socialWriteOverride?: boolean;
}

/**
 * Check whether a browser action should be blocked by the social media guardrail.
 *
 * @throws SocialMediaWriteBlockedError if the action is blocked.
 */
export function checkSocialMediaWriteGuard(opts: SocialWriteGuardOptions): void {
  if (opts.socialWriteOverride === true) {
    // Explicit override — log and allow. The caller must have Omer's approval.
    console.warn(
      `[social-media-guardrail] OVERRIDE: write action "${opts.actionKind}" ` +
        `on "${opts.currentUrl}" allowed via explicit _socialWriteOverride. ` +
        `Ensure real-time Omer approval exists in Slack/WA.`
    );
    return;
  }

  if (!BLOCKED_WRITE_ACTION_KINDS.has(opts.actionKind)) {
    return; // Read-only action — navigation, snapshot, screenshot etc. — permitted.
  }

  const domain = extractDomain(opts.currentUrl);
  if (domain !== null && BLOCKED_SOCIAL_WRITE_DOMAINS.has(domain)) {
    throw new SocialMediaWriteBlockedError(domain, opts.actionKind, opts.currentUrl);
  }
}
