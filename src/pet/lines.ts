/**
 * 宠物台词库：从 public/pet-lines.json 加载，按类别随机取一句。
 *
 * 格式见 docs/pet-lines.md。台词按类别分组，每类是一组候选句，
 * 触发时随机挑一句，避免重复单调。
 */

export type LineCategory = "idle" | "correct" | "wrong" | "levelup" | "feed";

type LineSet = Partial<Record<LineCategory, string[]>>;

let lines: LineSet = {};
let loaded = false;
let loading: Promise<void> | null = null;

function sanitize(v: unknown): LineSet {
  const out: LineSet = {};
  if (!v || typeof v !== "object") return out;
  for (const cat of ["idle", "correct", "wrong", "levelup", "feed"] as LineCategory[]) {
    const arr = (v as Record<string, unknown>)[cat];
    if (Array.isArray(arr)) {
      out[cat] = arr.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
    }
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

/** 取某一类的随机台词；没有则返回 null。 */
export function pickLine(cat: LineCategory): string | null {
  const pool = lines[cat];
  if (!pool || pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}
