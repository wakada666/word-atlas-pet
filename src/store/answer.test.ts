import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, WordRef } from "../atlas/types";
import { answer, buildSession } from "./session";
import { Rating } from "./srs";
import { defaultSettings, store, type ActiveSession, type Progress, type Settings, type Step } from "./store";

const words: WordRef[] = [1, 2, 3, 4, 5, 6].map((n, i) => ({
  id: `w${n}`,
  word: `word${n}`,
  zh: `词${n}`,
  ipa: "",
  cefr: 1,
  topic: 0,
  media: 0,
  order: i,
}));
const atlas = { words, byId: new Map(words.map((w) => [w.id, w])) } as unknown as Atlas;

// Node 下没有浏览器持久化，给最小 stub，让 store 的保存逻辑静默通过。
const g = globalThis as Record<string, unknown>;
g.window ??= { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} };
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const progress: Progress = {
  version: 2,
  datasetId: "test",
  cards: {},
  bookmarks: [],
  days: {},
  typing: [],
  session: null,
  mistakes: [],
};
const settings: Settings = { ...defaultSettings, dailyNew: 2, startLevel: 0 };

type QuizStep = Step & { kind: "meaning" | "picture" | "listen" | "spell" };

const sess = () => store.get().progress.session!;
const jump = (index: number) => store.progress((p) => ({ ...p, session: { ...p.session!, index } }));
const stepAt = (index: number) => sess().steps[index] as QuizStep;
const retryCount = (s: ActiveSession, id: string) => s.steps.filter((x) => x.id === id && "retry" in x && x.retry).length;

function fresh(kind?: QuizStep["kind"]) {
  store.progress((p) => ({ ...p, session: buildSession(atlas, progress, settings) }));
  const index = sess().steps.findIndex((x) => (kind ? x.kind === kind : x.kind !== "intro" && x.kind !== "spell"));
  jump(index);
  return { index, step: stepAt(index) };
}

/** 作答并返回本次是否新增重练、以及重练的位置（靠近队尾时会被钳到末尾）。 */
function answerAt(index: number, correct: boolean) {
  const step = stepAt(index);
  const before = sess().steps.length;
  answer(atlas, step, correct, correct ? Rating.Good : Rating.Again, correct ? step.id : "wrong");
  const after = sess();
  return { step, before, after, inserted: after.steps.length > before ? Math.min(before, index + 4) : -1 };
}

test("答错会在后面插入重练步骤，且不重复评级", () => {
  const { index, step } = fresh("spell");
  const r = answerAt(index, false);
  assert.equal(r.after.steps.length, r.before + 1);
  const inserted = r.after.steps[r.inserted];
  assert.equal(inserted.id, step.id);
  assert.equal("retry" in inserted && inserted.retry, true);
  assert.equal(r.after.graded[step.id], Rating.Again);
});

test("重练始终同题型，且没有次数上限", () => {
  const { index, step } = fresh("spell");
  let at = index;
  for (let n = 1; n <= 3; n++) {
    const r = answerAt(at, false);
    assert.equal(retryCount(r.after, step.id), n);
    assert.equal(r.after.steps[r.inserted].kind, "spell");
    at = r.inserted;
  }
});

test("拼写答错后需要连续答对两次才结束", () => {
  const { index, step } = fresh("spell");
  const r1 = answerAt(index, false);
  assert.equal(sess().reinforce?.[step.id], 2);

  const r2 = answerAt(r1.inserted, true);
  assert.equal(r2.after.steps.length, r1.after.steps.length + 1, "第一次答对后还要再来一次");
  assert.equal(sess().reinforce?.[step.id], 1);
  assert.equal(r2.after.steps[r2.inserted].kind, "spell");

  const r3 = answerAt(r2.inserted, true);
  assert.equal(r3.inserted, -1, "第二次答对后不再追加");
  assert.equal(sess().reinforce?.[step.id], undefined);
});

test("拼写第二次答错会重新计算连续答对次数", () => {
  const { index, step } = fresh("spell");
  const r1 = answerAt(index, false);
  const r2 = answerAt(r1.inserted, true);
  assert.equal(sess().reinforce?.[step.id], 1);
  answerAt(r2.inserted, false);
  assert.equal(sess().reinforce?.[step.id], 2);
});

test("选择题答错后答对一次即结束", () => {
  const { index, step } = fresh();
  const r1 = answerAt(index, false);
  assert.equal(r1.after.steps.length, r1.before + 1);
  assert.equal(sess().reinforce?.[step.id], 1);

  const r2 = answerAt(r1.inserted, true);
  assert.equal(r2.inserted, -1);
  assert.equal(sess().reinforce?.[step.id], undefined);
});

test("首次就答对不会产生重练", () => {
  const { index, step } = fresh("spell");
  const r = answerAt(index, true);
  assert.equal(r.inserted, -1);
  assert.equal(r.after.steps.length, r.before);
  assert.equal(sess().reinforce?.[step.id], undefined);
});
