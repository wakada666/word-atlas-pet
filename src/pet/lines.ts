/**
 * 宠物台词库：从 public/pet-lines.json 加载，按「性格 + 类别」随机取一句。
 *
 * 格式见 docs/pet-lines.md。台词按性格（sweet 乖巧 / tsundere 傲娇 / mean 刻薄）
 * 分组，每个性格下再按类别（idle/correct/wrong/levelup/feed）分组成候选句数组，
 * 触发时随机挑一句，避免重复单调。
 */

import type { Personality } from "./engine";

export type LineCategory = "idle" | "correct" | "wrong" | "levelup" | "feed";

type LineSet = Partial<Record<LineCategory, string[]>>;
type PersonalityLines = Partial<Record<Personality, LineSet>>;

const CATEGORIES: LineCategory[] = ["idle", "correct", "wrong", "levelup", "feed"];
const PERSONALITY_KEYS: Personality[] = ["sweet", "tsundere", "mean"];

let lines: PersonalityLines = {};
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

/** 预加载台词（幂等）。加载失败时静默降级为空台词库。 */
export function loadPetLines(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (loading) return loading;
  loading = fetch("pet-lines.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((v) => {
      lines = sanitize(v);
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
export function pickLine(personality: Personality, cat: LineCategory): string | null {
  const primary = lines[personality]?.[cat];
  const pool = primary && primary.length > 0 ? primary : lines.sweet?.[cat];
  if (!pool || pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}
