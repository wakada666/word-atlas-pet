import type { Atlas, WordRef } from "../atlas/types";
import { MEDIA } from "../atlas/types";
import { hashSeed, normalize, shuffle } from "../lib/text";
import { pickLine } from "../pet/lines";
import { isMastered, review, Rating, type Grade } from "./srs";
import { bumpDay, dayKey, store, SESSION_VERSION, type ActiveSession, type Progress, type QuizKind, type Settings, type Step } from "./store";

export function dueIds(p: Progress, now = Date.now()) {
  return Object.entries(p.cards)
    .filter(([, c]) => c.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => id);
}

export function newToday(p: Progress) {
  return p.days[dayKey()]?.n ?? 0;
}

/** Next unseen words along the learning path, starting at the learner's level. */
export function nextNew(atlas: Atlas, p: Progress, settings: Settings, count: number) {
  const out: string[] = [];
  const pass = (from: number) => {
    for (const w of atlas.words) {
      if (out.length >= count) return;
      if (w.cefr < from || p.cards[w.id] || out.includes(w.id)) continue;
      out.push(w.id);
    }
  };
  pass(settings.startLevel);
  if (out.length < count) pass(0);
  return out;
}

export function todayPlan(atlas: Atlas, p: Progress, s: Settings) {
  const due = dueIds(p).filter((id) => atlas.byId.has(id));
  const newLeft = Math.max(0, s.dailyNew - newToday(p));
  const fresh = nextNew(atlas, p, s, newLeft);
  return { due, fresh, minutes: Math.max(1, Math.round(due.length * 0.25 + fresh.length * 0.9)) };
}

/** 该题型是否以「拼写单词」的方式作答：拼写题，或专项训练下的补全句子。 */
export function isSpellLike(kind: QuizKind, drill: boolean): boolean {
  return kind === "spell" || (drill && kind === "picture");
}

function quizKind(ref: WordRef, p: Progress, s: Settings, salt: number): QuizKind {
  // 专项训练：所有题目统一为「补全句子」，作答方式在 UI 层切换为拼写输入。
  if (s.drill) return "picture";
  const c = p.cards[ref.id];
  const hasImg = !!(ref.media & MEDIA.img);
  const roll = hashSeed(ref.id + salt) % 100;
  if (!c || c.s < 2) {
    if (hasImg && roll < 45) return "picture";
    return roll < 80 ? "meaning" : "listen";
  }
  if (s.spell && (c.s >= 4 || roll < 35)) return roll < 75 ? "spell" : hasImg ? "picture" : "listen";
  return roll < 50 ? "listen" : hasImg ? "picture" : "meaning";
}

/** Distractors that look plausible: same level, similar spelling or length, different meaning. */
export function distractors(atlas: Atlas, ref: WordRef, kind: QuizKind, seed: number) {
  const target = normalize(ref.word);
  const zhCore = ref.zh.replace(/^[a-z.]+\s*/, "").split(/[；;，,]/)[0];
  const scored: [number, WordRef][] = [];
  const pool = atlas.words;
  const start = Math.max(0, ref.order - 400);
  for (let i = start; i < Math.min(pool.length, ref.order + 400); i++) {
    const w = pool[i];
    if (w.id === ref.id || normalize(w.word) === target) continue;
    if (zhCore && w.zh.includes(zhCore)) continue;
    let score = hashSeed(w.id + seed) % 100;
    if (kind === "listen" || kind === "picture") {
      if (w.word[0]?.toLowerCase() === target[0]) score += 120;
      score += Math.max(0, 60 - Math.abs(w.word.length - target.length) * 20);
    } else {
      if (w.cefr === ref.cefr) score += 40;
      if (w.zh.split(" ")[0] === ref.zh.split(" ")[0]) score += 60; // same part of speech
    }
    scored.push([score, w]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const seen = new Set<string>();
  const picks: string[] = [];
  for (const [, w] of scored) {
    const key = kind === "meaning" ? w.zh : normalize(w.word);
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(w.id);
    if (picks.length === 3) break;
  }
  return shuffle([ref.id, ...picks], seed);
}

export function buildSession(atlas: Atlas, p: Progress, s: Settings, opts?: { ids?: string[]; reviewOnly?: boolean }): ActiveSession {
  const seed = Date.now();
  const plan = todayPlan(atlas, p, s);
  const reviewIds = opts?.ids ? opts.ids.filter((id) => p.cards[id]) : plan.due.slice(0, 120);
  const newIds = opts?.ids ? opts.ids.filter((id) => !p.cards[id]) : opts?.reviewOnly ? [] : plan.fresh;
  const steps: Step[] = [];
  const quiz = (id: string, salt: number): Extract<Step, { kind: QuizKind }> => {
    const ref = atlas.byId.get(id)!;
    const kind = quizKind(ref, p, s, seed + salt);
    // 专项训练下补全句子用拼写作答，无需选项；spell 本来也没有选项。
    const needsOptions = kind !== "spell" && !s.drill;
    return { id, kind, options: needsOptions ? distractors(atlas, ref, kind, seed + salt) : undefined };
  };
  // Reviews first while attention is fresh, then new words in small groups:
  // meet five, recall those five in a different order, and finish with a spelling test.
  reviewIds.forEach((id, i) => steps.push({ ...quiz(id, i), test: true }));
  for (let g = 0; g < newIds.length; g += 5) {
    const group = newIds.slice(g, g + 5);
    group.forEach((id) => steps.push({ id, kind: "intro" }));
    shuffle(group, seed + g).forEach((id, i) => steps.push(quiz(id, 1000 + g + i)));
    shuffle(group, seed + g + 99).forEach((id) => steps.push({ id, kind: s.drill ? "picture" : "spell", test: true }));
  }
  return { v: SESSION_VERSION, id: `s${seed}`, started: seed, steps, index: 0, graded: {}, newIds, reviewIds };
}

export function gradeFor(kind: QuizKind, correct: boolean, ms: number, hinted: boolean): Grade {
  if (!correct) return Rating.Again;
  if (hinted) return Rating.Hard;
  const slow = kind === "spell" ? 20000 : 9000;
  const fast = kind === "spell" ? 6000 : 2500;
  if (ms > slow) return Rating.Hard;
  if (ms < fast && kind === "spell") return Rating.Easy;
  return Rating.Good;
}

/** Apply an answer. Only the first attempt for a word in a session updates memory and stats. */
export function answer(atlas: Atlas, step: Step & { kind: QuizKind }, correct: boolean, grade: Grade, value: string) {
  const { settings, progress, pet } = store.get();
  const active = progress.session;
  if (!active) return;
  // 答题对错让宠物说一句俏皮话（纯事件，无副作用）。
  // 延迟 700ms 错开单词读音；优先级 2，低于喂食(3)/升级(4)、高于闲时(0)。
  {
    const line = pickLine(pet.personality, correct ? "correct" : "wrong");
    if (line) store.say(line, 700, 2);
  }
  const first = !(step.id in active.graded) && !step.retry;
  // 学习/复习只累计经验；只有成功拼写（含专项训练的补全句子）才真正喂食，其余题型答对不算。
  const spellLike = isSpellLike(step.kind, settings.drill);
  const isTest = !step.retry && step.test === true;
  const fedBefore = active.tested ?? {};
  const shouldFeed = isTest && spellLike && correct && !(step.id in fedBefore);
  const feedKind = active.newIds.includes(step.id) ? "new" : "review";
  if (first) store.petStudy(feedKind);
  if (shouldFeed) store.petFeed(feedKind);
  store.progress((p) => {
    const sess = p.session;
    if (!sess) return p;
    let next: Progress = { ...p, session: { ...sess, pending: { correct, value } } };
    if (isTest) {
      next = { ...next, session: { ...next.session!, tested: { ...fedBefore, [step.id]: correct } } };
    }
    if (first) {
      next = {
        ...next,
        cards: { ...next.cards, [step.id]: review(p.cards[step.id], grade, Date.now(), settings.retention) },
        session: { ...next.session!, graded: { ...sess.graded, [step.id]: grade } },
        mistakes: correct ? next.mistakes : [step.id, ...next.mistakes.filter((x) => x !== step.id)].slice(0, 300),
      };
      next = bumpDay(next, { r: 1, c: correct ? 1 : 0, n: sess.newIds.includes(step.id) ? 1 : 0 });
    }
    const remaining = sess.reinforce?.[step.id] ?? 0;
    if (!correct || remaining > 1) {
      // 答错就隔几步原题型重练，直到答对；拼写答错后还需再连续答对一次才算过。
      const steps = [...next.session!.steps];
      const ref = atlas.byId.get(step.id)!;
      const at = Math.min(steps.length, sess.index + 4);
      steps.splice(at, 0, {
        id: step.id,
        kind: step.kind,
        retry: true,
        options: spellLike ? undefined : distractors(atlas, ref, step.kind, Date.now()),
      });
      const need = !correct ? (spellLike ? 2 : 1) : remaining - 1;
      next = { ...next, session: { ...next.session!, steps, reinforce: { ...sess.reinforce, [step.id]: need } } };
    } else if (remaining === 1) {
      const reinforce = { ...sess.reinforce };
      delete reinforce[step.id];
      next = { ...next, session: { ...next.session!, reinforce } };
    }
    return next;
  });
}

/** Move to the next step; `seconds` is time spent on this step, capped so idle tabs don't inflate stats. */
export function advance(seconds: number) {
  store.progress((p) => {
    const s = p.session;
    if (!s) return p;
    const index = s.index + 1;
    const finished = index >= s.steps.length ? Date.now() : undefined;
    const next = bumpDay(p, { t: Math.max(0, Math.min(90, Math.round(seconds))) });
    return { ...next, session: { ...s, index, pending: undefined, finished } };
  });
}

export function sessionStats(s: ActiveSession) {
  const graded = Object.values(s.graded);
  const correct = graded.filter((g) => g !== Rating.Again).length;
  return { total: graded.length, correct, accuracy: graded.length ? Math.round((correct / graded.length) * 100) : 0 };
}

export const masteredCount = (p: Progress) => Object.values(p.cards).filter(isMastered).length;
