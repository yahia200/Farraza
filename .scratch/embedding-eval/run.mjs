// Embeds the dataset with Ollama and reports how well the vectors separate strong / related / weak,
// and whether chunks group by profession. It measures the EMBEDDING, not Layer 3's scoring:
// every number here is a raw cosine between one requirement (query) and one chunk (document).
//
//   node .scratch/embedding-eval/run.mjs [--model qwen3-embedding:0.6b] [--url http://localhost:11434]
//                                        [--no-instruction] [--batch 32]
//
// Defaults: EMBEDDING_MODEL / EMBEDDING_BASE_URL from the environment, else the values above.
// Request shape mirrors apps/api/src/embedding/ollama-embedder.ts (POST /api/embed, truncate:false,
// instruction on queries only). Docs: https://docs.ollama.com/api/embed
// Vectors are cached per model in cache/, keyed by text, so reruns do not call Ollama again.
// Output: results/report-<model>.md and results/scores-<model>.json (raw cosine, requirement x chunk).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

process.on('uncaughtException', (e) => {
  console.error(`run failed: ${e.message}`);
  process.exit(1);
});

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const MODEL = opt('model', process.env.EMBEDDING_MODEL ?? 'qwen3-embedding:0.6b');
const BASE = opt('url', process.env.EMBEDDING_BASE_URL ?? 'http://localhost:11434');
const BATCH = Number(opt('batch', 32));
const USE_INSTRUCTION = !flag('no-instruction');
// Copy of REQUIREMENT_QUERY_INSTRUCTION in packages/shared/src/embedding-match.ts. Keep in sync by hand.
const INSTRUCTION = 'Instruct: Given a job requirement, retrieve resume passages that satisfy it\nQuery:';

const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const chunks = read('chunks.json');
const reqs = read('requirements.json');
const truth = new Map(read('ground-truth.json').map((g) => [g.requirementId, g]));

// ---------- embedding (with cache) ----------
const slug = MODEL.replace(/[^\w.-]/g, '_') + (USE_INSTRUCTION ? '' : '-noinstr');
mkdirSync(join(root, 'cache'), { recursive: true });
mkdirSync(join(root, 'results'), { recursive: true });
const cacheFile = join(root, 'cache', `${MODEL.replace(/[^\w.-]/g, '_')}.json`);
// A corrupt cache (e.g. a run killed mid-write) is only a cache: warn and rebuild it.
let cache = {};
if (existsSync(cacheFile)) {
  try {
    cache = JSON.parse(readFileSync(cacheFile, 'utf8'));
  } catch (e) {
    console.error(`ignoring unreadable cache ${cacheFile}: ${e.message}`);
  }
}
const keyOf = (t) => createHash('sha1').update(t).digest('hex');

async function embedAll(texts) {
  const missing = [...new Set(texts.filter((t) => !(keyOf(t) in cache)))];
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH);
    let res;
    try {
      res = await fetch(new URL('/api/embed', BASE), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, input: batch, truncate: false }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e) {
      throw new Error(`could not reach Ollama at ${BASE} (${e.message}). Is it running, and is ${MODEL} pulled?`);
    }
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const { embeddings } = await res.json();
    if (!Array.isArray(embeddings) || embeddings.length !== batch.length)
      throw new Error('Ollama returned a wrong number of vectors');
    batch.forEach((t, j) => (cache[keyOf(t)] = embeddings[j].map((v) => Math.round(v * 1e6) / 1e6)));
    process.stderr.write(`\rembedded ${Math.min(i + BATCH, missing.length)}/${missing.length}   `);
  }
  if (missing.length) {
    process.stderr.write('\n');
    writeFileSync(cacheFile, JSON.stringify(cache));
  }
  return texts.map((t) => cache[keyOf(t)]);
}

const qTexts = reqs.map((r) => (USE_INSTRUCTION ? INSTRUCTION : '') + r.text);
const qVecs = await embedAll(qTexts);
const cVecs = await embedAll(chunks.map((c) => c.text));
const dims = cVecs[0].length;

// ---------- maths ----------
const cosine = (a, b) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / Math.sqrt(na * nb);
};
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const quant = (a, q) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
// Probability a random positive outscores a random negative (Mann-Whitney U / rank-sum, ties averaged).
function auc(pos, neg) {
  if (!pos.length || !neg.length) return NaN;
  const all = [...pos.map((v) => [v, 1]), ...neg.map((v) => [v, 0])].sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j < all.length && all[j][0] === all[i][0]) j++;
    const avgRank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) if (all[k][1]) rankSum += avgRank;
    i = j;
  }
  return (rankSum - (pos.length * (pos.length + 1)) / 2) / (pos.length * neg.length);
}
const f = (v, d = 3) => (Number.isFinite(v) ? v.toFixed(d) : 'n/a');

// ---------- scores and labels ----------
const S = reqs.map((_, r) => cVecs.map((cv) => cosine(qVecs[r], cv)));
const labels = reqs.map((r) => {
  const g = truth.get(r.id);
  const strong = new Set(g.strong), related = new Set(g.related);
  return chunks.map((c) => (strong.has(c.id) ? 'strong' : related.has(c.id) ? 'related' : 'weak'));
});
const pairs = []; // flat list for aggregate stats
reqs.forEach((r, ri) =>
  chunks.forEach((c, ci) =>
    pairs.push({ ri, ci, s: S[ri][ci], label: labels[ri][ci], same: r.field === c.field, kind: c.kind, level: c.level }),
  ),
);
const sel = (fn) => pairs.filter(fn).map((p) => p.s);

// ---------- report ----------
const out = [];
const p = (line = '') => out.push(line);
p(`# Embedding evaluation: ${MODEL}`);
p();
p(`dimensions ${dims}, query instruction ${USE_INSTRUCTION ? 'ON' : 'OFF'}, ${chunks.length} chunks x ${reqs.length} requirements = ${pairs.length} pairs.`);
p('Scores are raw cosine similarity. "own field" = requirement and chunk from the same profession.');

p('\n## 1. Score by label');
p('| group | n | mean | p10 | median | p90 |');
p('|---|---|---|---|---|---|');
const row = (name, a) => p(`| ${name} | ${a.length} | ${f(mean(a))} | ${f(quant(a, 0.1))} | ${f(quant(a, 0.5))} | ${f(quant(a, 0.9))} |`);
row('strong', sel((x) => x.label === 'strong'));
row('related', sel((x) => x.label === 'related'));
row('weak, own field', sel((x) => x.label === 'weak' && x.same));
row('weak, other field', sel((x) => x.label === 'weak' && !x.same));

p('\n## 2. Separation (AUC: chance a random positive outscores a random negative; 0.5 = coin flip, 1 = perfect)');
p('| question | AUC |');
p('|---|---|');
const S_ = sel((x) => x.label === 'strong'), R_ = sel((x) => x.label === 'related'), W_ = sel((x) => x.label === 'weak');
p(`| strong vs everything else | ${f(auc(S_, [...R_, ...W_]))} |`);
p(`| strong vs related | ${f(auc(S_, R_))} |`);
p(`| strong vs weak | ${f(auc(S_, W_))} |`);
p(`| related vs weak | ${f(auc(R_, W_))} |`);
p(`| strong or related vs weak | ${f(auc([...S_, ...R_], W_))} |`);
const Wown = sel((x) => x.label === 'weak' && x.same);
p(`| strong vs weak, own field only (hard: same vocabulary) | ${f(auc(S_, Wown))} |`);
p(`| related vs weak, own field only | ${f(auc(R_, Wown))} |`);

p('\n## 3. Ranking per requirement (all 300 chunks ranked by cosine)');
const perReq = reqs.map((r, ri) => {
  const order = chunks.map((_, ci) => ci).sort((a, b) => S[ri][b] - S[ri][a]);
  const firstStrong = order.findIndex((ci) => labels[ri][ci] === 'strong') + 1;
  const top = (n) => order.slice(0, n);
  const strongTotal = labels[ri].filter((l) => l === 'strong').length;
  const posTotal = labels[ri].filter((l) => l !== 'weak').length;
  const sc = S[ri].filter((_, ci) => labels[ri][ci] === 'strong');
  const rest = S[ri].filter((_, ci) => labels[ri][ci] !== 'strong');
  return {
    r,
    mrr: 1 / firstStrong,
    firstStrong,
    strongAt10: top(10).filter((ci) => labels[ri][ci] === 'strong').length / Math.min(10, strongTotal),
    posAt10: top(10).filter((ci) => labels[ri][ci] !== 'weak').length / Math.min(10, posTotal),
    ownAt10: top(10).filter((ci) => chunks[ci].field === r.field).length / 10,
    auc: auc(sc, rest),
  };
});
p(`- mean reciprocal rank of the first strong chunk: **${f(mean(perReq.map((x) => x.mrr)))}** (1.0 = a strong chunk is always rank 1)`);
p(`- strong chunks found in the top 10 (recall@10, capped at 10): **${f(mean(perReq.map((x) => x.strongAt10)))}**`);
p(`- top 10 that are strong or related (precision@10, capped): **${f(mean(perReq.map((x) => x.posAt10)))}**`);
p(`- top 10 that come from the requirement's own field: **${f(mean(perReq.map((x) => x.ownAt10)))}**`);
p(`- per-requirement AUC strong vs rest: mean ${f(mean(perReq.map((x) => x.auc)))}, min ${f(Math.min(...perReq.map((x) => x.auc)))}`);
p('\nWorst 8 requirements (lowest AUC for strong vs rest):');
p('| requirement | AUC | first strong at rank | text |');
p('|---|---|---|---|');
for (const x of [...perReq].sort((a, b) => a.auc - b.auc).slice(0, 8))
  p(`| ${x.r.id} | ${f(x.auc)} | ${x.firstStrong} | ${x.r.text} |`);

p('\n## 4. Chunk kind x label (own-field pairs only: which kinds of text fool the model?)');
p('| chunk kind | n pairs | mean cosine | % of pairs labelled strong/related |');
p('|---|---|---|---|');
for (const kind of ['evidence', 'adjacent', 'trap', 'generic']) {
  const a = pairs.filter((x) => x.same && x.kind === kind);
  const lab = a.filter((x) => x.label !== 'weak').length / a.length;
  p(`| ${kind} | ${a.length} | ${f(mean(a.map((x) => x.s)))} | ${f(100 * lab, 1)}% |`);
}
// How often does a trap (labelled weak) outscore the WEAKEST strong chunk of its requirement?
let trapPairs = 0, trapAboveMin = 0, trapAboveMedian = 0, genAbove = 0, genPairs = 0;
reqs.forEach((r, ri) => {
  const sc = S[ri].filter((_, ci) => labels[ri][ci] === 'strong');
  const lo = Math.min(...sc), med = quant(sc, 0.5);
  chunks.forEach((c, ci) => {
    if (c.field !== r.field || labels[ri][ci] !== 'weak') return;
    if (c.kind === 'trap') { trapPairs++; if (S[ri][ci] >= lo) trapAboveMin++; if (S[ri][ci] >= med) trapAboveMedian++; }
    if (c.kind === 'generic') { genPairs++; if (S[ri][ci] >= lo) genAbove++; }
  });
});
p(`\n- traps (own field, labelled weak) scoring at least as high as the weakest strong chunk: **${f((100 * trapAboveMin) / trapPairs, 1)}%** of ${trapPairs}; as high as the median strong chunk: **${f((100 * trapAboveMedian) / trapPairs, 1)}%**`);
p(`- generic chunks (own field, weak) scoring at least as high as the weakest strong chunk: **${f((100 * genAbove) / genPairs, 1)}%** of ${genPairs}`);

p('\n## 5. Does seniority change the score? (strong pairs only)');
p('| CV level | n | mean cosine |');
p('|---|---|---|');
for (const lv of ['junior', 'mid', 'senior']) {
  const a = sel((x) => x.label === 'strong' && x.level === lv);
  p(`| ${lv} | ${a.length} | ${f(mean(a))} |`);
}

p('\n## 6. Field confusion: mean cosine, requirements of row field vs chunks of column field');
const fields = [...new Set(reqs.map((r) => r.field))];
const M = fields.map((a) =>
  fields.map((b) => mean(pairs.filter((x) => reqs[x.ri].field === a && chunks[x.ci].field === b).map((x) => x.s))),
);
const short = (s) => s.slice(0, 5).padEnd(5);
p('```');
p('        ' + fields.map(short).join(' '));
fields.forEach((a, i) => p(a.slice(0, 7).padEnd(8) + M[i].map((v) => f(v, 2).padEnd(5)).join(' ')));
p('```');
const diag = mean(M.map((r, i) => r[i]));
const off = mean(M.flatMap((r, i) => r.filter((_, j) => j !== i)));
p(`- diagonal mean ${f(diag)}, off-diagonal mean ${f(off)}, gap ${f(diag - off)}`);
const confusing = [];
M.forEach((r, i) => r.forEach((v, j) => i !== j && confusing.push([v, fields[i], fields[j]])));
p('- most confusable field pairs (requirements of A against chunks of B): ' +
  confusing.sort((a, b) => b[0] - a[0]).slice(0, 5).map((c) => `${c[1]}->${c[2]} ${f(c[0], 2)}`).join(', '));
const wrongTop = perReq.filter((x) => x.ownAt10 < 0.5).map((x) => x.r.id);
p(`- requirements whose top 10 is mostly (>50%) from OTHER fields: ${wrongTop.length ? wrongTop.join(', ') : 'none'}`);

p('\n## 7. Do chunks group by profession? (chunk to chunk, requirements not involved)');
// Pairs from different CVs only, so a CV's own neighbouring windows (same names, same employer) do not flatter it.
const sameF = [], diffF = [];
const nnSame = [];
chunks.forEach((a, i) => {
  const sims = [];
  chunks.forEach((b, j) => {
    if (i === j || a.cv === b.cv) return;
    const s = cosine(cVecs[i], cVecs[j]);
    sims.push([s, b.field === a.field]);
    if (j > i) (a.field === b.field ? sameF : diffF).push(s);
  });
  sims.sort((x, y) => y[0] - x[0]);
  nnSame.push(sims.slice(0, 5).filter((x) => x[1]).length / 5);
});
p(`- mean cosine, same field (other CV): ${f(mean(sameF))}; different field: ${f(mean(diffF))}`);
p(`- AUC same-field pair vs different-field pair: **${f(auc(sameF, diffF))}**`);
p(`- of each chunk's 5 nearest neighbours in other CVs, the share from the same field: **${f(mean(nnSame))}** (chance is ${f(mean(chunks.map((a) => chunks.filter((b) => b.cv !== a.cv && b.field === a.field).length / chunks.filter((b) => b.cv !== a.cv).length)))})`);
const byKind = {};
chunks.forEach((c, i) => (byKind[c.kind] ??= []).push(nnSame[i]));
p('- same-field neighbour share by chunk kind: ' + Object.entries(byKind).map(([k, v]) => `${k} ${f(mean(v), 2)}`).join(', '));

const report = out.join('\n') + '\n';
writeFileSync(join(root, 'results', `report-${slug}.md`), report);
writeFileSync(
  join(root, 'results', `scores-${slug}.json`),
  JSON.stringify({ model: MODEL, instruction: USE_INSTRUCTION, requirementIds: reqs.map((r) => r.id), chunkIds: chunks.map((c) => c.id), scores: S.map((row) => row.map((v) => Math.round(v * 1e4) / 1e4)) }),
);
console.log(report);
console.error(`wrote results/report-${slug}.md and results/scores-${slug}.json`);
