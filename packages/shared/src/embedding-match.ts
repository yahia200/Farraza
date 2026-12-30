/**
 * Layer 3 (embedding match) scoring maths (.scratch/candidate-matching/layer3-spec.md "Shared",
 * ADR-0008). Pure and server-or-browser safe: no model, no database, no network.
 *
 * The chunk size, the number of chunks averaged, the cutoffs and the query wording were tested on
 * real CVs (2026-11-09 and 2026-11-18: 38 CVs, two Jobs, qwen3-embedding:0.6b, one rater; the evidence
 * is in .scratch/embedding-match/issues/12-cutoff-testing-on-real-cvs.md). The weights are still
 * placeholders. Cutoffs do not carry over between embedding models, instruction wordings or chunking:
 * re-test after changing any of them, and change the cutoffs and the chunking together.
 */

/** Characters per token. No tokenizer runs here, so windows are measured in characters. */
export const CHARS_PER_TOKEN = 4;
/**
 * Window size in tokens. Short windows (about 50 tokens, 200 characters) beat 400-token ones: a long
 * window mixes many topics, so its one score blurs them (AUC for weak on a back-end Job: 0.72 with
 * 400-token windows, 0.81 with these).
 */
export const CHUNK_SIZE_TOKENS = 50;
/** Overlap between neighbouring windows in tokens (24 characters). */
export const CHUNK_OVERLAP_TOKENS = 6;
/** Window size in characters (200). */
export const CHUNK_SIZE_CHARS = CHUNK_SIZE_TOKENS * CHARS_PER_TOKEN;
/** Overlap in characters (24). */
export const CHUNK_OVERLAP_CHARS = CHUNK_OVERLAP_TOKENS * CHARS_PER_TOKEN;
/**
 * How much of a CV is scored, in characters from its start; the rest is not embedded. Set so that
 * 5,000 CVs of this length fit Cloudflare's free 10,000 neurons a day (ADR-0010): 2 neurons a CV is
 * 1,860 tokens at 1,075 neurons per million, and 34 windows of about 54 tokens (the mean of 38 real
 * English CVs, 2026-12-30) are 1,840. Denser text costs more: the densest of them had 82 a window.
 * Prices: https://developers.cloudflare.com/workers-ai/platform/pricing/. Keyword matching still
 * reads the whole stored text (`CV_TEXT_CAP`).
 */
export const SCORED_CV_CHARS = 6_000;
/**
 * Stored beside every chunk vector. Bump it whenever `chunkCvText` would cut the same text
 * differently (size, overlap, blank rule, `SCORED_CV_CHARS`) OR the way `scoreApplication` combines chunk scores changes,
 * so stored scores made the old way can be told apart (the re-embed command re-scores them). Version 1
 * was 1600-character windows scored by the best chunk; 2 is 200-character windows scored by the mean
 * of the best two; 3 is the same over the first `SCORED_CV_CHARS` only.
 */
export const CHUNKER_VERSION = 3;

/**
 * Cuts the first `SCORED_CV_CHARS` of a CV text into fixed-size overlapping windows and drops blank ones. The index of a chunk in the
 * result is its chunk index. Windows are counted in code points, so a character made of two UTF-16
 * units is never split across a window edge. Section-aware chunking is later, and only if the
 * evaluation shows fixed windows score badly.
 */
export function chunkCvText(text: string): string[] {
  const points = Array.from(text).slice(0, SCORED_CV_CHARS);
  const step = CHUNK_SIZE_CHARS - CHUNK_OVERLAP_CHARS;
  const chunks: string[] = [];
  for (let start = 0; start < points.length; start += step) {
    const end = start + CHUNK_SIZE_CHARS;
    const window = points.slice(start, end).join("");
    if (window.trim() !== "") chunks.push(window);
    // The window reached the end of the text: the next one would only repeat the overlap.
    if (end >= points.length) break;
  }
  return chunks;
}

/** Weight of a must-have Requirement in the overall number. */
export const MUST_HAVE_WEIGHT = 1;
/** Weight of a nice-to-have Requirement in the overall number. Placeholder. */
export const NICE_TO_HAVE_WEIGHT = 0.1;

/**
 * How many of a Requirement's best chunk scores are averaged into its score. One lucky chunk (a skill
 * named in passing) no longer decides a Requirement alone; with fewer chunks than this, all are used.
 */
export const SCORE_TOP_CHUNKS = 2;

/**
 * A score at or above this is `strong`. With this window size (`CHUNKER_VERSION` 2, whole CVs), tested on 38
 * CVs x two Jobs (532 cells) with qwen3-embedding:0.6b (2026-11-18): every cutoff pair within 0.01 of
 * the best had its strong minimum between 0.495 and 0.50. Retest if the model, the chunking or the
 * instruction changes.
 */
export const SCORE_STRONG_MIN = 0.5;
/**
 * A score below this is `weak`. Same test: the best weak maximum was 0.41 to 0.44. With the window
 * placement shipped (24 characters of overlap) 0.42 and 0.5 give balanced accuracy 0.638 on both Jobs
 * together (0.680 front-end, 0.583 back-end); other overlaps from 0 to 50 gave 0.62 to 0.66, so
 * where the windows start moves it by about 0.02. The old chunking with its own best cutoffs scored
 * 0.595. These two only fit this chunking: on 1600-character windows scored by the best chunk they do
 * worse than the old pair.
 */
export const SCORE_WEAK_MAX = 0.42;

/**
 * Put before a Requirement's text when it is embedded as a query (documents get none). Provisional
 * wording from the notes file; the Qwen3-Embedding template has not been checked.
 */
export const REQUIREMENT_QUERY_INSTRUCTION =
  "Instruct: Given a job requirement, retrieve resume passages that satisfy it\nQuery:";

/** A stored vector with the model that made it. Its length is `vector.length`. */
export type EmbeddedVector = { model: string; vector: readonly number[] };

/** The part of a Requirement the scorer needs. */
export type ScoredRequirement = {
  id: string;
  tier: "must_have" | "nice_to_have";
};

export type ScoreRefusal =
  | "model_mismatch"
  | "length_mismatch"
  | "missing_requirement_vector"
  | "no_chunks";

export type ApplicationScore =
  | {
      ok: true;
      /** Weighted mean over all Requirements; `null` when there are none (nothing to rank by). */
      overall: number | null;
      /** Requirement id to its score: the mean of its best `SCORE_TOP_CHUNKS` dot products over the CV's chunks. */
      requirements: Record<string, number>;
    }
  | { ok: false; reason: ScoreRefusal };

const weightOf = (tier: ScoredRequirement["tier"]): number =>
  tier === "must_have" ? MUST_HAVE_WEIGHT : NICE_TO_HAVE_WEIGHT;

function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

/** The mean of the `count` largest values (all of them when there are fewer). `values` is not empty. */
function meanOfBest(values: readonly number[], count: number): number {
  const best = [...values].sort((a, b) => b - a).slice(0, count);
  return best.reduce((sum, value) => sum + value, 0) / best.length;
}

/**
 * Scores one Application. A Requirement's score is the mean of its best `SCORE_TOP_CHUNKS` dot
 * products over the CV's chunks (the vectors are L2-normalised by the embedder, so the dot product is
 * the cosine: ADR-0008); the overall number is the mean over all Requirements weighted by tier.
 *
 * Refuses, with a reason and never a number, when the vectors it would compare differ in model or
 * length, when a listed Requirement has no vector, or when the CV has no chunks (a best-of-nothing
 * must not read as a low score). Nothing is stored here: a band is `bandOf` of a score.
 */
export function scoreApplication(
  requirementVectors: Readonly<Record<string, EmbeddedVector>>,
  chunkVectors: readonly EmbeddedVector[],
  requirements: readonly ScoredRequirement[],
): ApplicationScore {
  if (requirements.length === 0)
    return { ok: true, overall: null, requirements: {} };

  const wanted: EmbeddedVector[] = [];
  for (const requirement of requirements) {
    const found = requirementVectors[requirement.id];
    if (!found) return { ok: false, reason: "missing_requirement_vector" };
    wanted.push(found);
  }
  if (chunkVectors.length === 0) return { ok: false, reason: "no_chunks" };

  const first = wanted[0]!;
  const all = [...wanted, ...chunkVectors];
  if (all.some((v) => v.model !== first.model))
    return { ok: false, reason: "model_mismatch" };
  if (all.some((v) => v.vector.length !== first.vector.length)) {
    return { ok: false, reason: "length_mismatch" };
  }

  const scores: Record<string, number> = {};
  let weighted = 0;
  let totalWeight = 0;
  requirements.forEach((requirement, index) => {
    const query = wanted[index]!.vector;
    const score = meanOfBest(
      chunkVectors.map((chunk) => dot(query, chunk.vector)),
      SCORE_TOP_CHUNKS,
    );
    scores[requirement.id] = score;
    const weight = weightOf(requirement.tier);
    weighted += weight * score;
    totalWeight += weight;
  });
  return { ok: true, overall: weighted / totalWeight, requirements: scores };
}

export type MatchBand = "strong" | "related" | "weak";

/**
 * The label for one Requirement's score. Nothing about a band or a threshold is stored: change the
 * constants and every read changes with them.
 */
export function bandOf(score: number): MatchBand {
  if (score >= SCORE_STRONG_MIN) return "strong";
  if (score < SCORE_WEAK_MAX) return "weak";
  return "related";
}
