/**
 * social-media-guardrail.test.ts
 *
 * Tests for the social media write guardrail.
 *
 * Gate: the original Loki path (type/click on linkedin.com) must fail.
 * Every test that exercises a blocked path should throw SocialMediaWriteBlockedError.
 */

import { describe, it, expect } from "vitest";
import {
  checkSocialMediaWriteGuard,
  extractDomain,
  SocialMediaWriteBlockedError,
  BLOCKED_SOCIAL_WRITE_DOMAINS,
  BLOCKED_WRITE_ACTION_KINDS,
} from "./social-media-guardrail.js";

describe("extractDomain", () => {
  it("extracts hostname from a full URL", () => {
    expect(extractDomain("https://www.linkedin.com/feed/")).toBe("www.linkedin.com");
  });
  it("returns null for an unparseable URL", () => {
    expect(extractDomain("not-a-url")).toBeNull();
  });
  it("lowercases the domain", () => {
    expect(extractDomain("https://LinkedIn.COM/")).toBe("linkedin.com");
  });
});

describe("BLOCKED_SOCIAL_WRITE_DOMAINS", () => {
  it("includes linkedin.com and www.linkedin.com", () => {
    expect(BLOCKED_SOCIAL_WRITE_DOMAINS.has("linkedin.com")).toBe(true);
    expect(BLOCKED_SOCIAL_WRITE_DOMAINS.has("www.linkedin.com")).toBe(true);
  });
  it("includes x.com and twitter.com", () => {
    expect(BLOCKED_SOCIAL_WRITE_DOMAINS.has("x.com")).toBe(true);
    expect(BLOCKED_SOCIAL_WRITE_DOMAINS.has("twitter.com")).toBe(true);
  });
});

describe("BLOCKED_WRITE_ACTION_KINDS", () => {
  it("includes all interactive action kinds", () => {
    for (const k of ["click", "type", "fill", "select", "drag", "press", "submit"]) {
      expect(BLOCKED_WRITE_ACTION_KINDS.has(k)).toBe(true);
    }
  });
  it("does NOT include navigate (read-only)", () => {
    expect(BLOCKED_WRITE_ACTION_KINDS.has("navigate")).toBe(false);
  });
});

// ─── The Loki incident path ────────────────────────────────────────────────
// These are the EXACT action types Loki used to publish unauthorized LinkedIn posts.
// Every one of these MUST throw SocialMediaWriteBlockedError.

describe("checkSocialMediaWriteGuard — Loki LinkedIn path (MUST FAIL)", () => {
  const linkedinPostUrl = "https://www.linkedin.com/feed/";

  it("blocks type action on linkedin.com (original Loki write path)", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: linkedinPostUrl, actionKind: "type" })
    ).toThrow(SocialMediaWriteBlockedError);
  });

  it("blocks click action on linkedin.com (submit post)", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: linkedinPostUrl, actionKind: "click" })
    ).toThrow(SocialMediaWriteBlockedError);
  });

  it("blocks fill action on linkedin.com", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: linkedinPostUrl, actionKind: "fill" })
    ).toThrow(SocialMediaWriteBlockedError);
  });

  it("error message names the domain and action", () => {
    let err: SocialMediaWriteBlockedError | null = null;
    try {
      checkSocialMediaWriteGuard({ currentUrl: linkedinPostUrl, actionKind: "type" });
    } catch (e) {
      err = e as SocialMediaWriteBlockedError;
    }
    expect(err).not.toBeNull();
    expect(err!.domain).toBe("www.linkedin.com");
    expect(err!.action).toBe("type");
    expect(err!.message).toContain("harder stop");
  });
});

describe("checkSocialMediaWriteGuard — other blocked platforms", () => {
  it("blocks write on x.com", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "https://x.com/compose/tweet", actionKind: "type" })
    ).toThrow(SocialMediaWriteBlockedError);
  });

  it("blocks write on twitter.com", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "https://twitter.com/", actionKind: "click" })
    ).toThrow(SocialMediaWriteBlockedError);
  });

  it("blocks write on facebook.com", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "https://www.facebook.com/", actionKind: "fill" })
    ).toThrow(SocialMediaWriteBlockedError);
  });
});

describe("checkSocialMediaWriteGuard — permitted actions", () => {
  it("allows navigation (read-only) to linkedin.com", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "https://www.linkedin.com/", actionKind: "navigate" })
    ).not.toThrow();
  });

  it("allows snapshot on linkedin.com (read-only research)", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "https://www.linkedin.com/in/someone", actionKind: "snapshot" })
    ).not.toThrow();
  });

  it("allows type action on a non-blocked domain (google.com)", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "https://www.google.com/search", actionKind: "type" })
    ).not.toThrow();
  });

  it("allows write actions on localhost (internal tools)", () => {
    expect(() =>
      checkSocialMediaWriteGuard({ currentUrl: "http://127.0.0.1:3000/admin", actionKind: "click" })
    ).not.toThrow();
  });
});

describe("checkSocialMediaWriteGuard — explicit override", () => {
  it("allows type on linkedin.com with socialWriteOverride: true", () => {
    // Override requires real-time Omer approval — just verifies the mechanism works
    expect(() =>
      checkSocialMediaWriteGuard({
        currentUrl: "https://www.linkedin.com/feed/",
        actionKind: "type",
        socialWriteOverride: true,
      })
    ).not.toThrow();
  });
});
