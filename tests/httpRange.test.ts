import test from "node:test";
import assert from "node:assert/strict";
import { contentRange, parseRange } from "../src/lib/httpRange";

/**
 * The render-file endpoint streams WebM/PNG artifacts, and a media element drives it with
 * range requests. Getting this wrong does not throw — it silently breaks seeking, or serves a
 * truncated file that looks fine in curl.
 */
test("no header → whole resource", () => {
  assert.deepEqual(parseRange(null, 1000), { kind: "full" });
  assert.deepEqual(parseRange("", 1000), { kind: "full" });
});

test("explicit closed range", () => {
  assert.deepEqual(parseRange("bytes=0-99", 1000), { kind: "partial", start: 0, end: 99 });
  assert.deepEqual(parseRange(" bytes=200-299 ", 16448), {
    kind: "partial",
    start: 200,
    end: 299,
  });
});

test("open-ended range runs to the end", () => {
  assert.deepEqual(parseRange("bytes=500-", 1000), { kind: "partial", start: 500, end: 999 });
});

test("media elements open with bytes=0-, which is a partial of the whole", () => {
  assert.deepEqual(parseRange("bytes=0-", 1000), { kind: "partial", start: 0, end: 999 });
});

test("suffix form means the last N bytes", () => {
  assert.deepEqual(parseRange("bytes=-100", 1000), { kind: "partial", start: 900, end: 999 });
  // asking for more than exists clamps to the start instead of failing
  assert.deepEqual(parseRange("bytes=-5000", 1000), { kind: "partial", start: 0, end: 999 });
});

test("end beyond the resource is clipped, never a short read of a wrong length", () => {
  assert.deepEqual(parseRange("bytes=900-9999", 1000), { kind: "partial", start: 900, end: 999 });
});

test("unsatisfiable shapes are rejected", () => {
  assert.deepEqual(parseRange("bytes=1000-2000", 1000), { kind: "unsatisfiable" }); // start == size
  assert.deepEqual(parseRange("bytes=500-400", 1000), { kind: "unsatisfiable" }); // inverted
  assert.deepEqual(parseRange("bytes=-0", 1000), { kind: "unsatisfiable" }); // empty suffix
  assert.deepEqual(parseRange("bytes=0-", 0), { kind: "unsatisfiable" }); // empty file
});

test("foreign or multi ranges fall back to a full response", () => {
  assert.deepEqual(parseRange("items=0-10", 1000), { kind: "full" });
  assert.deepEqual(parseRange("bytes=0-10,20-30", 1000), { kind: "full" });
  assert.deepEqual(parseRange("bytes=abc-def", 1000), { kind: "full" });
});

test("contentRange reports the true total size", () => {
  assert.equal(contentRange(0, 99, 16448), "bytes 0-99/16448");
});

test("length math: a partial of n bytes serves n bytes", () => {
  const plan = parseRange("bytes=200-299", 16448);
  assert.equal(plan.kind, "partial");
  if (plan.kind === "partial") {
    assert.equal(plan.end - plan.start + 1, 100);
  }
});
