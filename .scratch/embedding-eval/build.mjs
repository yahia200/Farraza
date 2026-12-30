// Merges fields/*.json (+ optional cross-field.json) into the three dataset files and validates them.
// Run from the repo root: node .scratch/embedding-eval/build.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Any unexpected file error (missing folder, unreadable file, failed write) ends with one clear line.
process.on('uncaughtException', (e) => {
  console.error(`build failed: ${e.message}`);
  process.exit(1);
});

const root = dirname(fileURLToPath(import.meta.url));
const fieldsDir = join(root, 'fields');
const problems = [];
const bad = (msg) => problems.push(msg);

const chunks = [];
const requirements = [];
const truth = new Map(); // requirementId -> { strong:Set, related:Set }

for (const file of readdirSync(fieldsDir).filter((f) => f.endsWith('.json')).sort()) {
  let data;
  try {
    data = JSON.parse(readFileSync(join(fieldsDir, file), 'utf8'));
  } catch (e) {
    bad(`${file}: invalid JSON (${e.message})`);
    continue;
  }
  const slug = data.field;
  let n = 0;
  for (const cv of data.cvs ?? []) {
    cv.chunks.forEach((c, i) => {
      n++;
      chunks.push({ id: c.id, field: slug, cv: cv.id, level: cv.level, order: i + 1, kind: c.kind, text: c.text });
      if (c.text.length < 120 || c.text.length > 300) bad(`${c.id}: ${c.text.length} chars`);
      if (!['evidence', 'adjacent', 'trap', 'generic'].includes(c.kind)) bad(`${c.id}: kind ${c.kind}`);
    });
  }
  if (n !== 25) bad(`${file}: ${n} chunks, expected 25`);
  const kinds = {};
  for (const c of chunks.filter((c) => c.field === slug)) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  if ((kinds.evidence ?? 0) < 9 || (kinds.adjacent ?? 0) < 5 || (kinds.trap ?? 0) < 3 || (kinds.generic ?? 0) < 4)
    bad(`${file}: kind mix ${JSON.stringify(kinds)}`);
  if ((data.requirements ?? []).length !== 5) bad(`${file}: ${(data.requirements ?? []).length} requirements, expected 5`);
  for (const r of data.requirements ?? []) {
    requirements.push({ id: r.id, field: slug, text: r.text, tier: r.tier });
    if (!['must_have', 'nice_to_have'].includes(r.tier)) bad(`${r.id}: tier ${r.tier}`);
  }
  for (const g of data.groundTruth ?? []) {
    truth.set(g.requirementId, { strong: new Set(g.strong), related: new Set(g.related) });
  }
}

// Optional cross-field additions: { "<requirementId>": { "strong": [...], "related": [...] } }
const crossFile = join(root, 'cross-field.json');
if (existsSync(crossFile)) {
  const cross = JSON.parse(readFileSync(crossFile, 'utf8'));
  for (const [rid, add] of Object.entries(cross)) {
    const t = truth.get(rid);
    if (!t) { bad(`cross-field: unknown requirement ${rid}`); continue; }
    for (const id of add.strong ?? []) { t.related.delete(id); t.strong.add(id); }
    for (const id of add.related ?? []) if (!t.strong.has(id)) t.related.add(id);
  }
}

const chunkIds = new Set(chunks.map((c) => c.id));
if (chunkIds.size !== chunks.length) bad('duplicate chunk ids');
const reqIds = new Set(requirements.map((r) => r.id));
if (reqIds.size !== requirements.length) bad('duplicate requirement ids');

const groundTruth = [];
for (const r of requirements) {
  const t = truth.get(r.id);
  if (!t) { bad(`${r.id}: no ground truth`); continue; }
  for (const id of [...t.strong, ...t.related]) if (!chunkIds.has(id)) bad(`${r.id}: unknown chunk ${id}`);
  for (const id of t.strong) if (t.related.has(id)) bad(`${r.id}: ${id} in both lists`);
  if (t.strong.size < 1 || t.strong.size > 12) bad(`${r.id}: ${t.strong.size} strong`);
  if (t.related.size < 2) bad(`${r.id}: ${t.related.size} related`);
  groundTruth.push({ requirementId: r.id, strong: [...t.strong].sort(), related: [...t.related].sort() });
}

writeFileSync(join(root, 'chunks.json'), JSON.stringify(chunks, null, 2));
writeFileSync(join(root, 'requirements.json'), JSON.stringify(requirements, null, 2));
writeFileSync(join(root, 'ground-truth.json'), JSON.stringify(groundTruth, null, 2));

const total = chunks.length * requirements.length;
const s = groundTruth.reduce((a, g) => a + g.strong.length, 0);
const rel = groundTruth.reduce((a, g) => a + g.related.length, 0);
console.log(`chunks ${chunks.length}, requirements ${requirements.length}, pairs ${total}`);
console.log(`strong ${s}, related ${rel}, weak ${total - s - rel} (strong ${((100 * s) / total).toFixed(1)}%)`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(' - ' + p);
  process.exitCode = 1;
} else console.log('valid');
