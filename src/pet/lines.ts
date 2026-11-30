/**
 * 宠物台词库：从 public/pet-lines.json 加载，按「性格 + 类别」随机取一句。
 *
 * 格式见 docs/pet-lines.md。台词按性格（sweet 乖巧 / tsundere 傲娇 / mean 刻薄）
 * 分组，每个性格下再按类别（idle/correct/wrong/levelup/feed）分组成候选句数组，
 * 触发时随机挑一句，避免重复单调。
 *
 * 每句台词还可搭配一段预合成语音（public/pet-voice/，由 scripts/synth-lines.mjs
 * 生成）。manifest.json 记录「性格+类别 → 音频路径」映射，pickLine 返回
 * { text, voice }，voice 为音频相对路径（可能为 null）。
 */

import type { Personality } from "./engine";

export type LineCategory = "idle" | "correct" | "wrong" | "levelup" | "feed";

export interface LinePick {
  text: string;
  /** 预合成语音的相对路径（相对 public/），没有则为 null。 */
  voice: string | null;
}

type LineSet = Partial<Record<LineCategory, string[]>>;
type PersonalityLines = Partial<Record<Personality, LineSet>>;
type VoiceManifest = Partial<Record<Personality, Partial<Record<LineCategory, string[]>>>>;

const CATEGORIES: LineCategory[] = ["idle", "correct", "wrong", "levelup", "feed"];
const PERSONALITY_KEYS: Personality[] = ["sweet", "tsundere", "mean"];

let lines: PersonalityLines = {};
let voices: VoiceManifest = {};
let loaded = false;
let loading: Promise<void> | null = null;

function sanitizeSet(v: unknown): LineSet {
  const out: LineSet = {};
  if (!v || typeof v !== "object") return out;
  for (const cat of CATEGORIES) {
    const arr = (v as Record<string, unknown>)[cat];
    if (Array.isArray(arr)) {
      out[cat] = arr.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
    }
  }
  return out;
}

function sanitize(v: unknown): PersonalityLines {
  const out: PersonalityLines = {};
  if (!v || typeof v !== "object") return out;
  const obj = v as Record<string, unknown>;
  // 新格式：顶层按性格分组。sweet 缺省时回退到顶层类别数组（兼容旧文件）。
  const hasPersonalities = PERSONALITY_KEYS.some((p) => obj[p] && typeof obj[p] === "object");
  if (hasPersonalities) {
    for (const p of PERSONALITY_KEYS) out[p] = sanitizeSet(obj[p]);
  } else {
    out.sweet = sanitizeSet(obj);
  }
  return out;
}

function sanitizeVoices(v: unknown): VoiceManifest {
  const out: VoiceManifest = {};
  if (!v || typeof v !== "object") return out;
  const obj = v as Record<string, unknown>;
  for (const p of PERSONALITY_KEYS) {
    const set = obj[p];
    if (!set || typeof set !== "object") continue;
    const entry: Partial<Record<LineCategory, string[]>> = {};
    for (const cat of CATEGORIES) {
      const arr = (set as Record<string, unknown>)[cat];
      if (Array.isArray(arr)) entry[cat] = arr.filter((x): x is string => typeof x === "string" && x.length > 0);
    }
    out[p] = entry;
  }
  return out;
}

/** 预加载台词与语音映射（幂等）。加载失败时静默降级。 */
export function loadPetLines(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (loading) return loading;
  loading = Promise.all([
    fetch("pet-lines.json").then((r) => (r.ok ? r.json() : null)),
    fetch("pet-voice/manifest.json").then((r) => (r.ok ? r.json() : null)),
  ])
    .then(([text, voice]) => {
      lines = sanitize(text);
      voices = sanitizeVoices(voice);
      loaded = true;
    })
    .catch(() => {
      loaded = true;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** 取某个性格、某一类的随机台词；没有则回退到乖巧性格，再没有返回 null。 */
export function pickLine(personality: Personality, cat: LineCategory): LinePick | null {
  let pool = lines[personality]?.[cat];
  let used = personality;
  if (!pool || pool.length === 0) {
    pool = lines.sweet?.[cat];
    used = "sweet";
  }
  if (!pool || pool.length === 0) return null;
  const i = Math.floor(Math.random() * pool.length);
  const text = pool[i];
  const vset = voices[used]?.[cat];
  const voice = vset && vset[i] ? vset[i] : null;
  return { text, voice };
}
