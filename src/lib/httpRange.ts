/**
 * Single-range HTTP byte parsing.
 *
 * Extracted from the render file route because range handling is where a streaming endpoint
 * either works with <video> or silently breaks seeking, and it is pure arithmetic — no fs, no
 * response object — so it can be asserted directly.
 *
 * Deliberately narrow: one range only. Multipart/byteranges is not what a media element asks
 * for, and half-open/`suffix:` forms are the only extras worth honouring.
 */
export type RangePlan =
  | { kind: "full" }
  | { kind: "partial"; start: number; end: number }
  | { kind: "unsatisfiable" };

export function parseRange(header: string | null, size: number): RangePlan {
  if (!header) return { kind: "full" };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return { kind: "full" }; // unparseable → serve the whole thing rather than fail

  const rawStart = match[1];
  const rawEnd = match[2];
  if (size <= 0) return { kind: "unsatisfiable" };

  let start: number;
  let end: number;

  if (rawStart === "" && rawEnd === "") return { kind: "full" };

  if (rawStart === "") {
    // `bytes=-N` means the last N bytes.
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return { kind: "unsatisfiable" };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    // `bytes=N-` runs to the end of the resource.
    end = rawEnd === "" ? size - 1 : Number(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { kind: "unsatisfiable" };
  }

  if (start < 0 || start >= size || end < start) return { kind: "unsatisfiable" };
  return { kind: "partial", start, end: Math.min(end, size - 1) };
}

/** `Content-Range` value for a decided partial response. */
export function contentRange(start: number, end: number, size: number): string {
  return `bytes ${start}-${end}/${size}`;
}
