#!/usr/bin/env node
/**
 * 从 qwerty-learner 的人教版（PEP）词库生成「按年级」的本地词库。
 *
 * 输入：../data-src/qwerty/PEPXiaoXue*_T.json、PEPChuZhong*_T.json
 * 输出：public/local-atlas/pep-{3..9}/（已在 .gitignore 中，仅本地自用）
 *
 * 词表来源 qwerty-learner（GPL-3.0，整理自人教版教材）。已在开放图鉴中的词
 * 复用原有词条与图片/录音；新增词没有媒体，界面会显示占位图并用系统语音朗读。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.resolve(root, "..", "data-src", "qwerty");
const OPEN = path.join(root, "public", "atlas");
const OUT = path.join(root, "public", "local-atlas");

const GRADES = [
  { grade: 3, cefr: "A1", files: ["PEPXiaoXue3_1_T.json", "PEPXiaoXue3_2_T.json"] },
  { grade: 4, cefr: "A1", files: ["PEPXiaoXue4_1_T.json", "PEPXiaoXue4_2_T.json"] },
  { grade: 5, cefr: "A1", files: ["PEPXiaoXue5_1_T.json", "PEPXiaoXue5_2_T.json"] },
  { grade: 6, cefr: "A1", files: ["PEPXiaoXue6_1_T.json", "PEPXiaoXue6_2_T.json"] },
  { grade: 7, cefr: "A2", files: ["PEPChuZhong7_1_T.json", "PEPChuZhong7_2_T.json"] },
  { grade: 8, cefr: "A2", files: ["PEPChuZhong8_1_T.json", "PEPChuZhong8_2_T.json"] },
  { grade: 9, cefr: "A2", files: ["PEPChuZhong9_1_T.json"] },
];
const LABELS = { 3: "三年级", 4: "四年级", 5: "五年级", 6: "六年级", 7: "七年级", 8: "八年级", 9: "九年级" };

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const norm = (w) => String(w || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const slug = (w) => {
  const s = String(w)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return s || `w-${norm(w).slice(0, 40) || "word"}`;
};

/* ---------- 开放图鉴：复用词条与媒体 ---------- */

const openIndex = readJson(path.join(OPEN, "index.json"));
const openEntries = new Map();
for (let n = 0; n * openIndex.chunk < openIndex.count; n++) {
  for (const e of readJson(path.join(OPEN, `entries/${n}.json`))) openEntries.set(e.id, e);
}
const openByWord = new Map();
for (const row of openIndex.words) if (!openByWord.has(norm(row[1]))) openByWord.set(norm(row[1]), row);

const MEDIA_FILES = [
  [1, ["img/ID.webp", "thumb/ID.webp"]],
  [2, ["audio/uk/ID.mp3"]],
  [4, ["audio/us/ID.mp3"]],
  [8, ["audio/ex/ID.mp3"]],
  [16, ["audio/ex2/ID.mp3"]],
];

function linkMedia(id, bits, outDir) {
  let m = bits;
  for (const [bit, rels] of MEDIA_FILES) {
    if (!(m & bit)) continue;
    const paths = rels.map((r) => r.replace("ID", id));
    if (paths.some((rel) => !fs.existsSync(path.join(OPEN, rel)))) {
      m &= ~bit;
      continue;
    }
    for (const rel of paths) {
      const to = path.join(outDir, rel);
      if (fs.existsSync(to)) continue;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      try {
        fs.linkSync(path.join(OPEN, rel), to);
      } catch {
        fs.copyFileSync(path.join(OPEN, rel), to);
      }
    }
  }
  return m;
}

/* ---------- 文本处理 ---------- */

const POS = /^(n|v|vt|vi|adj|adv|prep|pron|conj|num|art|int|aux|abbr)\.?$/i;

/** qwerty 的 trans 是字符串数组，可能带 "n." 前缀，也可能用分号分隔多个义项。 */
function sensesFromTrans(trans, word) {
  const out = [];
  for (const raw of trans || []) {
    let text = String(raw || "")
      .replace(/\[[^\]]*\]/g, "")
      .replace(/（[^）]*）/g, "")
      .trim();
    if (!text) continue;
    let pos = "";
    const m = text.match(/^([a-z]{1,4})\.\s*(.+)$/i);
    if (m && POS.test(`${m[1]}.`)) {
      pos = `${m[1].toLowerCase()}.`;
      text = m[2];
    }
    for (const seg of text.split(/[；;]/)) {
      const zh = seg.split(/[，,]/)[0].trim();
      if (!zh) continue;
      out.push({ pos, zh, en: "" });
      if (out.length >= 2) break;
    }
    if (out.length >= 2) break;
  }
  if (!out.length) out.push({ pos: "", zh: "", en: "" });
  if (word.includes(" ")) for (const s of out) if (!s.pos) s.pos = "phr.";
  return out.filter((s) => s.zh);
}

const TOPICS = [
  ["education", /\b(school|class|classroom|teacher|student|pupil|book|pen|pencil|crayon|ruler|eraser|bag|desk|chair|lesson|study|learn|homework|math|maths|english|chinese|science|library|dictionary|notebook|exam|test|grade|course|university|college)\b/],
  ["sport", /\b(ball|football|basketball|volleyball|ping|pong|baseball|swim|swimming|run|running|jump|race|game|sport|team|player|coach|match|tennis|badminton)\b/],
  ["nature", /\b(animal|zoo|cat|dog|bird|fish|tiger|lion|panda|monkey|elephant|rabbit|horse|duck|pig|cow|sheep|tree|flower|grass|mountain|river|lake|sea|sky|sun|moon|star|rain|snow|wind|cloud|forest|earth|world|plant)\b/],
  ["travel", /\b(bus|car|bike|bicycle|train|plane|airplane|ship|boat|taxi|subway|ticket|map|hotel|trip|travel|holiday|beach|airport|station)\b/],
  ["city", /\b(city|town|street|road|park|shop|store|market|hospital|museum|restaurant|bank|supermarket|cinema)\b/],
  ["health", /\b(doctor|nurse|dentist|medicine|ill|sick|fever|cough|cold|headache|toothache|body|head|hair|face|eye|ear|nose|mouth|hand|arm|leg|foot|feet|tooth|teeth)\b/],
  ["emotion", /\b(happy|sad|angry|afraid|glad|sorry|love|like|hate|tired|excited|worried|laugh|cry|smile)\b/],
  ["technology", /\b(computer|phone|television|tv|radio|camera|internet|email|robot|screen|video)\b/],
  ["arts", /\b(music|song|sing|dance|draw|paint|picture|art|film|movie|story)\b/],
  ["economy", /\b(money|yuan|dollar|price|buy|sell|pay|cost|cheap|expensive|rich|poor)\b/],
  ["media", /\b(news|newspaper|report|program|channel)\b/],
];
const topicOf = (word) => {
  const tokens = String(word).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const [key, re] of TOPICS) if (tokens.some((t) => re.test(t))) return key;
  return "daily";
};

/* ---------- 生成 ---------- */

function build({ grade, cefr, files }) {
  const outDir = path.join(OUT, `pep-${grade}`);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, "entries"), { recursive: true });

  const cefrIdx = Math.max(0, openIndex.cefr.indexOf(cefr));
  const daily = Math.max(0, openIndex.topics.findIndex(([k]) => k === "daily"));
  const usedIds = new Set();
  const seen = new Set();
  const rows = [];
  const entries = [];
  let reused = 0;

  for (const file of files) {
    const list = readJson(path.join(SRC, file));
    for (const rec of list) {
      const word = String(rec.name || "").trim();
      const key = norm(word);
      if (!word || !key || seen.has(key)) continue;
      seen.add(key);

      const openRow = openByWord.get(key);
      if (openRow && openEntries.get(openRow[0]) && !usedIds.has(openRow[0])) {
        const id = openRow[0];
        usedIds.add(id);
        const m = linkMedia(id, openRow[6], outDir);
        rows.push([...openRow.slice(0, 6), m]);
        entries.push({ ...openEntries.get(id), m });
        reused++;
        continue;
      }

      const base = slug(word);
      let id = base;
      for (let n = 2; usedIds.has(id); n++) id = `${base.slice(0, 56)}-${n}`;
      usedIds.add(id);

      const senses = sensesFromTrans(rec.trans, word);
      const zh = senses.map((s) => `${s.pos} ${s.zh}`.trim()).join("；");
      const ipa = String(rec.ukphone || rec.usphone || "").trim();
      const topic = topicOf(word);
      const topicIdx = openIndex.topics.findIndex(([k]) => k === topic);

      rows.push([id, word, zh, ipa ? `/${ipa.replace(/^\/|\/$/g, "")}/` : "", cefrIdx, topicIdx >= 0 ? topicIdx : daily, 0]);
      entries.push({
        id,
        w: word,
        uk: ipa ? `/${ipa.replace(/^\/|\/$/g, "")}/` : "",
        us: String(rec.usphone || "").trim() ? `/${String(rec.usphone).replace(/^\/|\/$/g, "")}/` : "",
        senses,
        ex: [],
        col: [],
        fam: [],
        syn: [],
        ant: [],
        tip: "",
        cefr,
        topic: topicIdx >= 0 ? topic : "daily",
        note: "",
        m: 0,
      });
    }
  }

  const chunk = 100;
  for (let n = 0; n * chunk < rows.length; n++) {
    fs.writeFileSync(path.join(outDir, `entries/${n}.json`), JSON.stringify(entries.slice(n * chunk, (n + 1) * chunk)));
  }

  const index = {
    id: `word-atlas-pep-${grade}`,
    version: 1,
    name: LABELS[grade],
    license: "词表：qwerty-learner 人教版（GPL-3.0，仅本地自用）· 媒体：CC BY 4.0 word-atlas",
    count: rows.length,
    examples: entries.reduce((n, e) => n + e.ex.length, 0),
    illustrated: rows.filter((r) => r[6] & 1).length,
    voiced: rows.filter((r) => r[6] & 2).length,
    chunk,
    topics: openIndex.topics,
    cefr: openIndex.cefr,
    fields: openIndex.fields,
    words: rows,
  };
  fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index));
  console.log(
    `${LABELS[grade].padEnd(4)} ${String(rows.length).padStart(4)} 词 · 复用媒体 ${String(reused).padStart(3)} · 仅文本 ${String(rows.length - reused).padStart(3)}`,
  );
}

for (const spec of GRADES) build(spec);
