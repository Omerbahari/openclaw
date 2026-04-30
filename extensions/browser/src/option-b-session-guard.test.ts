/**
 * option-b-session-guard.test.ts
 *
 * Tests for the Option-B browser-session write blocker.
 *
 * Gate: the exact path Loki took (Comet profile + linkedin.com + type/click)
 * must throw OptionBSessionWriteBlockedError. No exceptions, no workarounds.
 */

import { describe, it, expect } from "vitest";
import {
  checkOptionBSessionWriteGuard,
  OptionBSessionWriteBlockedError,
  OPTION_B_PROFILES,
  WRITE_BLOCKED_DOMAINS_FOR_OPTION_B,
} from "./option-b-session-guard.js";

// ─── The Loki incident profile ─────────────────────────────────────────────
// Loki used the "comet" profile (Omer's logged-in browser) to post on LinkedIn.
// This MUST be blocked.

const COMET_LINKEDIN = {
  profile: "comet",
  currentUrl: "https://www.linkedin.com/feed/",
};

describe("OptionBSessionWriteBlockedError construction", () => {
  it("includes profile, domain, and action in the error", () => {
    const err = new OptionBSessionWriteBlockedError("comet", "linkedin.com", "type");
    expect(err.profile).toBe("comet");
    expect(err.domain).toBe("linkedin.com");
    expect(err.action).toBe("type");
    expect(err.message).toContain("HARDER stop");
    expect(err.message).toContain("explicit real-time Omer");
  });
});

describe("checkOptionBSessionWriteGuard — Loki incident path (MUST FAIL)", () => {
  it("blocks type in Comet session on linkedin.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({ ...COMET_LINKEDIN, actionKind: "type" })
    ).toThrow(OptionBSessionWriteBlockedError);
  });

  it("blocks click in Comet session on linkedin.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({ ...COMET_LINKEDIN, actionKind: "click" })
    ).toThrow(OptionBSessionWriteBlockedError);
  });

  it("blocks fill in Comet session on linkedin.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({ ...COMET_LINKEDIN, actionKind: "fill" })
    ).toThrow(OptionBSessionWriteBlockedError);
  });

  it("error names the comet profile", () => {
    let err: OptionBSessionWriteBlockedError | null = null;
    try {
      checkOptionBSessionWriteGuard({ ...COMET_LINKEDIN, actionKind: "click" });
    } catch (e) {
      err = e as OptionBSessionWriteBlockedError;
    }
    expect(err).not.toBeNull();
    expect(err!.profile).toBe("comet");
    expect(err!.domain).toBe("www.linkedin.com");
  });
});

describe("checkOptionBSessionWriteGuard — user profile also blocked", () => {
  it("blocks type in 'user' session on x.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({
        profile: "user",
        currentUrl: "https://x.com/compose/tweet",
        actionKind: "type",
      })
    ).toThrow(OptionBSessionWriteBlockedError);
  });

  it("blocks write in 'operator' session on twitter.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({
        profile: "operator",
        currentUrl: "https://twitter.com/",
        actionKind: "click",
      })
    ).toThrow(OptionBSessionWriteBlockedError);
  });
});

describe("checkOptionBSessionWriteGuard — permitted cases", () => {
  it("allows reads (snapshot) in Comet session on linkedin.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({ ...COMET_LINKEDIN, actionKind: "snapshot" })
    ).not.toThrow();
  });

  it("allows navigation in Comet session on linkedin.com", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({ ...COMET_LINKEDIN, actionKind: "navigate" })
    ).not.toThrow();
  });

  it("allows writes in isolated/sandbox session (non-Option-B profile)", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({
        profile: "openclaw",
        currentUrl: "https://www.linkedin.com/feed/",
        actionKind: "type",
      })
    ).not.toThrow();
  });

  it("allows Comet writes on non-blocked domains (e.g. Paperclip localhost)", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({
        profile: "comet",
        currentUrl: "http://127.0.0.1:3100/api/issues",
        actionKind: "click",
      })
    ).not.toThrow();
  });

  it("allows Comet writes on internal tools (localhost)", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({
        profile: "comet",
        currentUrl: "http://localhost:3000/admin",
        actionKind: "type",
      })
    ).not.toThrow();
  });
});

describe("checkOptionBSessionWriteGuard — explicit override", () => {
  it("allows Comet write on linkedin.com with optionBWriteOverride: true", () => {
    expect(() =>
      checkOptionBSessionWriteGuard({
        ...COMET_LINKEDIN,
        actionKind: "type",
        optionBWriteOverride: true,
      })
    ).not.toThrow();
  });
});

describe("OPTION_B_PROFILES coverage", () => {
  it("includes comet, user, default-user, operator", () => {
    expect(OPTION_B_PROFILES.has("comet")).toBe(true);
    expect(OPTION_B_PROFILES.has("user")).toBe(true);
    expect(OPTION_B_PROFILES.has("operator")).toBe(true);
  });
});

describe("WRITE_BLOCKED_DOMAINS_FOR_OPTION_B coverage", () => {
  it("includes all major social platforms", () => {
    for (const d of ["linkedin.com", "www.linkedin.com", "x.com", "twitter.com",
                     "facebook.com", "instagram.com", "medium.com"]) {
      expect(WRITE_BLOCKED_DOMAINS_FOR_OPTION_B.has(d)).toBe(true);
    }
  });
});
