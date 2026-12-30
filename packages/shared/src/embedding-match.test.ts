import { describe, expect, it } from "vitest";
import {
  CHUNKER_VERSION,
  CHUNK_OVERLAP_CHARS,
  CHUNK_OVERLAP_TOKENS,
  CHUNK_SIZE_CHARS,
  CHUNK_SIZE_TOKENS,
  NICE_TO_HAVE_WEIGHT,
  REQUIREMENT_QUERY_INSTRUCTION,
  SCORE_STRONG_MIN,
  SCORED_CV_CHARS,
  SCORE_TOP_CHUNKS,
  SCORE_WEAK_MAX,
  bandOf,
  chunkCvText,
  scoreApplication,
  type EmbeddedVector,
} from "./embedding-match.js";

const M = "model-a";
const vec = (vector: number[], model = M): EmbeddedVector => ({
  model,
  vector,
});

describe("scoreApplication", () => {
  // Unit vectors in 2 dimensions, so the dot products are known by hand.
  const A = vec([1, 0]);
  const B = vec([0, 1]);
  const chunks = [vec([0, 1]), vec([0.6, 0.8]), vec([0.8, 0.6])];
  const must = (id: string) => ({ id, tier: "must_have" as const });
  const nice = (id: string) => ({ id, tier: "nice_to_have" as const });

  it("scores a Requirement by the mean of its best two chunks", () => {
    // dot(A, chunks) = 0, 0.6, 0.8 -> (0.6 + 0.8) / 2 = 0.7; dot(B, chunks) = 1, 0.8, 0.6 -> (1 + 0.8) / 2 = 0.9
    const result = scoreApplication({ a: A, b: B }, chunks, [
      must("a"),
      must("b"),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.requirements.a).toBeCloseTo(0.7, 10);
    expect(result.requirements.b).toBeCloseTo(0.9, 10);
  });

  it("averages the best two even when every dot product is negative", () => {
    // dot(A, ...) = -0.8, -0.6: both are the best two.
    const result = scoreApplication(
      { a: A },
      [vec([-0.8, 0.6]), vec([-0.6, 0.8])],
      [must("a")],
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.requirements.a).toBeCloseTo(-0.7, 10);
  });

  it("takes the best two of the chunks, so a third and lower ones change nothing", () => {
    // dot(A, ...) = 0.9, 0.5, -0.9 -> (0.9 + 0.5) / 2; the -0.9 chunk is not part of it.
    const withLow = scoreApplication(
      { a: A },
      [vec([0.9, Math.sqrt(0.19)]), vec([0.5, Math.sqrt(0.75)]), vec([-0.9, Math.sqrt(0.19)])],
      [must("a")],
    );
    if (!withLow.ok) throw new Error("expected ok");
    expect(withLow.requirements.a).toBeCloseTo(0.7, 10);
  });

  it("does not let one lucky chunk carry the score: a single hit is halved by the next best", () => {
    // dot(A, ...) = 1, 0, 0: the best chunk alone would say 1, the mean of the best two says 0.5.
    const result = scoreApplication(
      { a: A },
      [vec([1, 0]), vec([0, 1]), vec([0, -1])],
      [must("a")],
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.requirements.a).toBeCloseTo(0.5, 10);
  });

  it("scores a CV with one chunk by that chunk, with nothing averaged in", () => {
    const result = scoreApplication({ a: A }, [vec([0.6, 0.8])], [must("a")]);
    if (!result.ok) throw new Error("expected ok");
    expect(result.requirements.a).toBeCloseTo(0.6, 10);
  });

  it("is the plain mean of two chunks", () => {
    const result = scoreApplication(
      { a: A },
      [vec([0.2, Math.sqrt(0.96)]), vec([0.6, 0.8])],
      [must("a")],
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.requirements.a).toBeCloseTo(0.4, 10);
  });

  it("weights a must-have 1 and a nice-to-have 0.1 in the overall number", () => {
    // (1 * 0.7 + 0.1 * 0.9) / 1.1
    const result = scoreApplication({ a: A, b: B }, chunks, [
      must("a"),
      nice("b"),
    ]);
    if (!result.ok) throw new Error("expected ok");
    expect(result.overall).toBeCloseTo(0.79 / 1.1, 10);
  });

  it("is the plain mean when every Requirement is a must-have", () => {
    const result = scoreApplication({ a: A, b: B }, chunks, [
      must("a"),
      must("b"),
    ]);
    if (!result.ok) throw new Error("expected ok");
    expect(result.overall).toBeCloseTo(0.8, 10);
  });

  it("counts a weak nice-to-have for much less than a weak must-have", () => {
    // a scores 0.7, b scores 0.9 but is nice-to-have: overall stays close to a. Swapped tiers differ.
    const niceB = scoreApplication({ a: A, b: B }, chunks, [
      must("a"),
      nice("b"),
    ]);
    const niceA = scoreApplication({ a: A, b: B }, chunks, [
      nice("a"),
      must("b"),
    ]);
    if (!niceB.ok || !niceA.ok) throw new Error("expected ok");
    expect(niceB.overall).toBeLessThan(niceA.overall!);
  });

  it("ignores vectors of Requirements that are not in the list", () => {
    const result = scoreApplication({ a: A, b: B }, chunks, [must("a")]);
    if (!result.ok) throw new Error("expected ok");
    expect(Object.keys(result.requirements)).toEqual(["a"]);
    expect(result.overall).toBeCloseTo(0.7, 10);
  });

  it("returns no overall number for an empty Requirement list, and does not fail", () => {
    expect(scoreApplication({}, chunks, [])).toEqual({
      ok: true,
      overall: null,
      requirements: {},
    });
    expect(scoreApplication({}, [], [])).toEqual({
      ok: true,
      overall: null,
      requirements: {},
    });
  });

  it("refuses a CV with no chunks instead of returning a number", () => {
    expect(scoreApplication({ a: A }, [], [must("a")])).toEqual({
      ok: false,
      reason: "no_chunks",
    });
  });

  it("refuses a Requirement with no vector", () => {
    expect(scoreApplication({ a: A }, chunks, [must("a"), must("b")])).toEqual({
      ok: false,
      reason: "missing_requirement_vector",
    });
  });

  it("refuses to compare vectors of different models", () => {
    const result = scoreApplication(
      { a: A },
      [vec([1, 0], "model-b")],
      [must("a")],
    );
    expect(result).toEqual({ ok: false, reason: "model_mismatch" });
  });

  it("refuses a model mismatch among the chunks themselves", () => {
    const result = scoreApplication(
      { a: A },
      [vec([1, 0]), vec([1, 0], "model-b")],
      [must("a")],
    );
    expect(result).toEqual({ ok: false, reason: "model_mismatch" });
  });

  it("refuses a model mismatch among the Requirement vectors themselves", () => {
    const result = scoreApplication(
      { a: A, b: vec([0, 1], "model-b") },
      chunks,
      [must("a"), must("b")],
    );
    expect(result).toEqual({ ok: false, reason: "model_mismatch" });
  });

  it("refuses to compare vectors of different lengths", () => {
    const result = scoreApplication({ a: A }, [vec([1, 0, 0])], [must("a")]);
    expect(result).toEqual({ ok: false, reason: "length_mismatch" });
  });

  it("refuses a length mismatch among the chunks themselves", () => {
    const result = scoreApplication(
      { a: A },
      [vec([1, 0]), vec([1, 0, 0])],
      [must("a")],
    );
    expect(result).toEqual({ ok: false, reason: "length_mismatch" });
  });
});

describe("placeholder constants", () => {
  it("are the values the spec names", () => {
    expect(NICE_TO_HAVE_WEIGHT).toBe(0.1);
    expect(SCORE_STRONG_MIN).toBe(0.5);
    expect(SCORE_WEAK_MAX).toBe(0.42);
    expect(SCORE_TOP_CHUNKS).toBe(2);
    expect(CHUNKER_VERSION).toBe(3);
    expect(REQUIREMENT_QUERY_INSTRUCTION).toBe(
      "Instruct: Given a job requirement, retrieve resume passages that satisfy it\nQuery:",
    );
  });
});

describe("bandOf", () => {
  it.each([
    [0.5, "strong"],
    [0.5000001, "strong"],
    [0.9, "strong"],
    [1, "strong"],
    [0.4999999, "related"],
    [0.45, "related"],
    [0.42, "related"],
    [0.4199999, "weak"],
    [0.3, "weak"],
    [0, "weak"],
    [-0.2, "weak"],
  ] as const)("puts %s in %s", (score, band) => {
    expect(bandOf(score)).toBe(band);
  });
});

/**
 * Layer 3 (embedding match) scoring maths (.scratch/candidate-matching/layer3-spec.md "Shared",
 * ticket 02). Seams: chunkCvText, scoreApplication, bandOf. No model, no database.
 */

describe("chunkCvText", () => {
  it("uses about 50 tokens of window and 6 of overlap, at about 4 characters a token", () => {
    expect(CHUNK_SIZE_TOKENS).toBe(50);
    expect(CHUNK_OVERLAP_TOKENS).toBe(6);
    expect(CHUNK_SIZE_CHARS).toBe(200);
    expect(CHUNK_OVERLAP_CHARS).toBe(24);
  });

  it("cuts windows of the window size, each starting one step after the last", () => {
    const chunks = chunkCvText("x".repeat(500));
    // step = 200 - 24 = 176: windows start at 0, 176, 352
    expect(chunks.map((chunk) => chunk.length)).toEqual([200, 200, 148]);
  });

  it("overlaps neighbouring windows by the overlap size", () => {
    const text = Array.from({ length: 500 }, (_, i) =>
      String.fromCharCode(97 + (i % 26)),
    ).join("");
    const [first, second] = chunkCvText(text);
    expect(first!.slice(-CHUNK_OVERLAP_CHARS)).toBe(
      second!.slice(0, CHUNK_OVERLAP_CHARS),
    );
    expect(second).toBe(text.slice(176, 376));
  });

  it("returns one chunk for a CV shorter than a window", () => {
    expect(chunkCvText("Senior engineer, Postgres.")).toEqual([
      "Senior engineer, Postgres.",
    ]);
  });

  it("returns one chunk for a CV exactly one window long, with no trailing sliver", () => {
    expect(chunkCvText("y".repeat(CHUNK_SIZE_CHARS))).toHaveLength(1);
  });

  it("keeps a short tail window that holds text past the previous window", () => {
    // 250 characters: the second window starts at 176 and holds 74.
    const chunks = chunkCvText("z".repeat(250));
    expect(chunks.map((chunk) => chunk.length)).toEqual([200, 74]);
  });

  it("returns no chunks for empty or whitespace-only text", () => {
    expect(chunkCvText("")).toEqual([]);
    expect(chunkCvText(" \n\t  ")).toEqual([]);
  });

  it("drops a blank window in the middle of a text", () => {
    const text = "a".repeat(176) + " ".repeat(200) + "b".repeat(5);
    // [0,200) = a*176 + 24 spaces; [176,376) = spaces only (dropped); [352,381) = 24 spaces + b*5
    const chunks = chunkCvText(text);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.startsWith("a")).toBe(true);
    expect(chunks[1]!.endsWith("bbbbb")).toBe(true);
  });

  it("reads only the first SCORED_CV_CHARS of a long CV, which is 34 windows", () => {
    expect(SCORED_CV_CHARS).toBe(6_000);
    const kept = "a".repeat(SCORED_CV_CHARS);
    const chunks = chunkCvText(kept + "TAIL".repeat(1_000));
    expect(chunks).toHaveLength(34);
    expect(chunks).toEqual(chunkCvText(kept));
  });

  it("counts the limit in characters, so an emoji at the end of it is kept whole", () => {
    const chunks = chunkCvText("a".repeat(SCORED_CV_CHARS - 1) + "😀" + "TAIL");
    expect(chunks.at(-1)!.endsWith("a😀")).toBe(true);
  });

  it("never splits a character made of two UTF-16 units across a window edge", () => {
    const text = "a".repeat(199) + "😀" + "b".repeat(10);
    const chunks = chunkCvText(text);
    expect(chunks.length).toBeGreaterThan(1);
    // A lone surrogate is a half of a pair; the package's lib predates String.isWellFormed.
    const loneSurrogate =
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    for (const chunk of chunks) expect(chunk).not.toMatch(loneSurrogate);
  });
});
