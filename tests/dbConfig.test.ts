import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseNotConfiguredError } from "../src/db";
import { classifyDatabaseError } from "../src/lib/apiError";

/**
 * The whole point of this mapping is that an operator reads one code and knows what to touch.
 * A wrong classification is worse than none: labelling a rotated password as "not configured"
 * sends them to the Variables screen to re-add a variable that is already correct.
 */
const saved = process.env.DATABASE_URL;

function withUrl(value: string | undefined, fn: () => void): void {
  if (value === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = value;
  try {
    fn();
  } finally {
    if (saved === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = saved;
  }
}

test("an unconfigured runtime is reported as such, whatever the thrown error was", () => {
  withUrl(undefined, () => {
    assert.equal(classifyDatabaseError(new Error("anything")), "DATABASE_NOT_CONFIGURED");
    assert.equal(classifyDatabaseError(new DatabaseNotConfiguredError()), "DATABASE_NOT_CONFIGURED");
  });
});

test("the typed error wins even when a URL happens to be present", () => {
  withUrl("postgres://u:p@h:5432/db", () => {
    assert.equal(classifyDatabaseError(new DatabaseNotConfiguredError()), "DATABASE_NOT_CONFIGURED");
  });
});

test("transport failures are unreachable, not auth", () => {
  withUrl("postgres://u:p@h:5432/db", () => {
    assert.equal(classifyDatabaseError(Object.assign(new Error("connect ECONNREFUSED 10.0.0.5:5432"), { errno: "ECONNREFUSED" })), "DATABASE_UNREACHABLE");
    assert.equal(classifyDatabaseError(new Error("getaddrinfo ENOTFOUND db.neon.tech")), "DATABASE_UNREACHABLE");
    assert.equal(classifyDatabaseError(new Error("Connection terminated unexpectedly")), "DATABASE_UNREACHABLE");
    assert.equal(classifyDatabaseError(Object.assign(new Error("timeout"), { errno: "ETIMEDOUT" })), "DATABASE_UNREACHABLE");
  });
});

test("SQLSTATEs map to their real meaning", () => {
  withUrl("postgres://u:p@h:5432/db", () => {
    assert.equal(classifyDatabaseError({ code: "28P01" }), "DATABASE_AUTH_FAILED");
    assert.equal(classifyDatabaseError({ code: "3D000" }), "DATABASE_AUTH_FAILED");
    assert.equal(classifyDatabaseError({ code: "53300" }), "DATABASE_QUOTA_EXCEEDED");
  });
});

test("TLS rejection is separable from a bad host", () => {
  withUrl("postgres://u:p@h:5432/db", () => {
    assert.equal(classifyDatabaseError(new Error("self-signed certificate in certificate chain")), "DATABASE_TLS_REQUIRED");
  });
});

test("application bugs are NOT laundered into infrastructure errors", () => {
  withUrl("postgres://u:p@h:5432/db", () => {
    assert.equal(classifyDatabaseError(new TypeError("Cannot read properties of undefined")), null);
    assert.equal(classifyDatabaseError(new Error("invalid input syntax for type integer")), null);
    assert.equal(classifyDatabaseError(null), null);
    assert.equal(classifyDatabaseError("boom"), null);
  });
});

test("describeDatabaseTarget never leaks credentials", async () => {
  const { describeDatabaseTarget } = await import("../src/db");
  withUrl("postgres://svc:s3cr3t-pass@ep-cool-123.us-east.aws.neon.tech/neondb?sslmode=require", () => {
    const described = describeDatabaseTarget() ?? "";
    assert.ok(described.includes("ep-cool-123.us-east.aws.neon.tech"), described);
    assert.ok(described.includes("/neondb"), described);
    assert.ok(!described.includes("s3cr3t-pass"), "password must not appear");
    assert.ok(!described.includes("svc"), "role name must not appear");
  });
  withUrl("not a url at all", () => {
    assert.equal(describeDatabaseTarget(), "<unparseable connection string>");
  });
  withUrl(undefined, () => {
    assert.equal(describeDatabaseTarget(), null);
  });
});
