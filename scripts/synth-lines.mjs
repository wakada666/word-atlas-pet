#!/usr/bin/env node
/**
 * 把 public/pet-lines.json 里的宠物台词批量合成为 mp3 语音。
 *
 * 用法：node scripts/synth-lines.mjs
 * 依赖：edge-tts（微软免费 TTS）—— pip install edge-tts
 *
 * 输出：
 *   public/pet-voice/<性格>/<类别>/<序号>.mp3   音频文件（入库）
 *   public/pet-voice/manifest.json              性格+类别+序号 → 音频路径映射
 *
 * 台词一旦修改，重新跑本脚本即可增量更新（已存在且内容未变的句子会跳过）。
 * 音色分配见 VOICES；想换音色改这里即可（可用音色见 edge-tts --list-voices）。
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "public", "pet-lines.json");
const OUT = path.join(root, "public", "pet-voice");

// 三种性格 → 音色。都选中文自然音色：
const VOICES = {
  sweet: "zh-CN-XiaoyiNeural", // 女声，活泼可爱
  tsundere: "zh-CN-YunxiaNeural", // 男声，卡通可爱
  mean: "zh-CN-XiaoxiaoNeural", // 女声，温暖（配刻薄台词有反差）
};

const PERSONALITIES = ["sweet", "tsundere", "mean"];
const CATEGORIES = ["idle", "correct", "wrong", "levelup", "feed"];

function slug(text) {
  // 用内容哈希做稳定文件名，避免中文/标点路径问题。
  return createHash("md5").update(text).digest("hex").slice(0, 12);
}

function readLines() {
  const data = JSON.parse(fs.readFileSync(SRC, "utf8"));
  const out = {};
  for (const p of PERSONALITIES) {
    out[p] = {};
    const set = data[p] ?? {};
    for (const c of CATEGORIES) out[p][c] = Array.isArray(set[c]) ? set[c].filter((x) => typeof x === "string" && x.trim()) : [];
  }
  return out;
}

function synth(text, voice, outPath) {
  const r = spawnSync("python", ["-m", "edge_tts", "--voice", voice, "--text", text, "--write-media", outPath], {
    encoding: "utf8",
  });
  if (r.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`合成失败(${voice}): ${text}\n${r.stderr || r.stdout || ""}`);
  }
}

function main() {
  const lines = readLines();
  const manifest = {};
  let total = 0;
  let skipped = 0;
  let made = 0;

  for (const p of PERSONALITIES) {
    for (const c of CATEGORIES) {
      const arr = lines[p][c];
      const dir = path.join(OUT, p, c);
      fs.mkdirSync(dir, { recursive: true });
      manifest[p] ??= {};
      manifest[p][c] = arr.map((text, i) => {
        total++;
        const file = `${i}-${slug(text)}.mp3`;
        const rel = `pet-voice/${p}/${c}/${file}`;
        const full = path.join(dir, file);
        if (fs.existsSync(full)) {
          skipped++;
          return rel;
        }
        console.log(`[${p}/${c}] ${text}`);
        synth(text, VOICES[p], full);
        made++;
        return rel;
      });
    }
  }

  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1), "utf8");
  console.log(`\n完成：共 ${total} 句，新合成 ${made}，跳过已存在 ${skipped}。`);
  console.log(`manifest: public/pet-voice/manifest.json`);
}

main();
