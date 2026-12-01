import { useSyncExternalStore } from "react";

/**
 * 本地多用户账号。
 *
 * 这是一个纯前端的自托管应用，没有服务器：账号、盐值和口令摘要都只存在本机浏览器里。
 * 口令用 SHA-256(盐 + 口令) 存摘要，不存明文；但这只是「区分用户」，
 * 不构成真正的安全边界（能改本机存储的人就能改账号数据）。
 *
 * 每个用户的进度、设置（曲线 / 词库配置 / 以后的宠物状态）按 username 分命名空间存储，
 * 见 store.ts 里的 settingsKey / progressKey。
 */
export interface User {
  username: string;
  nickname: string;
  salt: string;
  hash: string;
  createdAt: number;
}

export type AuthResult = { ok: true } | { ok: false; error: string };

const USERS_KEY = "word-atlas:users";
const ACTIVE_KEY = "word-atlas:active-user";
/** 免登录保留时长：30 分钟内有访问就续期，超时后回到登录页。 */
export const SESSION_TTL_MS = 30 * 60_000;

const DEFAULT_USERS = [
  { username: "jingxuan", nickname: "景轩", password: "123456" },
  { username: "jingchen", nickname: "景辰", password: "123456" },
];

let users: User[] = [];
let currentName: string | null = null;
let ready = false;
let snapshot: { ready: boolean; current: User | null; users: User[] } = { ready: false, current: null, users: [] };
const listeners = new Set<() => void>();

function emit() {
  snapshot = { ready, current: users.find((u) => u.username === currentName) ?? null, users: [...users] };
  listeners.forEach((l) => l());
}

/* ---------- 口令摘要 ---------- */

function fallbackDigest(bytes: Uint8Array) {
  // 非安全上下文（例如局域网 http）没有 crypto.subtle，改用简单的双散列，仅用于区分账号。
  let a = 0x811c9dc5;
  let b = 0x1000193;
  for (const v of bytes) {
    a = Math.imul(a ^ v, 16777619) >>> 0;
    b = Math.imul(b ^ v, 2654435761) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

async function hashPassword(password: string, salt: string) {
  const bytes = new TextEncoder().encode(`word-atlas:${salt}:${password}`);
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return fallbackDigest(bytes);
}

function newSalt() {
  const bytes = new Uint8Array(8);
  try {
    globalThis.crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function makeUser(username: string, nickname: string, password: string): Promise<User> {
  const salt = newSalt();
  return { username, nickname, salt, hash: await hashPassword(password, salt), createdAt: Date.now() };
}

/* ---------- 登录态 ---------- */

/** 登录态存 { name, exp }；旧版本存的是纯用户名，按已过期处理，下次需重新登录。 */
function readSession(): string | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { name?: unknown; exp?: unknown } | null;
    if (typeof v?.name === "string" && typeof v.exp === "number" && v.exp > Date.now()) return v.name;
    localStorage.removeItem(ACTIVE_KEY);
  } catch {
    try {
      localStorage.removeItem(ACTIVE_KEY);
    } catch {
      /* 存储不可用时忽略 */
    }
  }
  return null;
}

function writeSession(name: string | null) {
  try {
    if (name) localStorage.setItem(ACTIVE_KEY, JSON.stringify({ name, exp: Date.now() + SESSION_TTL_MS }));
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* 浏览器拒绝写入时只在本次页面内保持登录 */
  }
}

/* ---------- 存储 ---------- */

function readUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (u): u is User =>
        !!u &&
        typeof u === "object" &&
        typeof (u as User).username === "string" &&
        typeof (u as User).nickname === "string" &&
        typeof (u as User).salt === "string" &&
        typeof (u as User).hash === "string",
    );
  } catch {
    return [];
  }
}

function persist() {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    /* 浏览器拒绝写入时账号只存在于本次会话 */
  }
}

/* ---------- 账号去重合并 ---------- */

/** 某个 username 名下所有学习记录 key 的前缀。 */
const userDataPrefix = (username: string) => `word-atlas:u:${username}:`;

/** 粗略衡量某账号的学习进度总量：所有词库的卡片数 + 宠物累计经验。 */
function progressScore(username: string): number {
  let cards = 0;
  let xp = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(userDataPrefix(username))) continue;
      if (k.endsWith(":pet")) {
        const pet = JSON.parse(localStorage.getItem(k) ?? "null") as { xp?: unknown } | null;
        if (typeof pet?.xp === "number" && Number.isFinite(pet.xp)) xp += pet.xp;
        continue;
      }
      // 进度 key：word-atlas:u:{name}:v2:{datasetId}
      if (k.includes(":v2:")) {
        const p = JSON.parse(localStorage.getItem(k) ?? "null") as { cards?: unknown } | null;
        if (p && typeof p.cards === "object" && p.cards) cards += Object.keys(p.cards).length;
      }
    }
  } catch {
    /* 读不到就按 0 计 */
  }
  return cards * 100 + xp;
}

/** 删除某个 username 名下的全部本地数据（进度 / 宠物 / 设置）。 */
function removeUserData(username: string) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(userDataPrefix(username))) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* 忽略 */
  }
}

/**
 * 启动时清理历史遗留的重复账号。两类重复：
 * 1. 大小写变体（早期未做归一化）：jingchen 与 Jingchen 各存一份数据；
 * 2. 完全同名的重复条目（列表里出现两个一模一样的 jingchen）。
 *
 * 按用户名小写归一化分组；每组保留一个条目（优先小写标准名，其次进度更多），
 * 其余条目删除。只有「大小写变体」才会清掉多余的那份本地数据；完全同名的条目
 * 共享同一份数据，只删列表里的重复项即可。
 */
function dedupeUsers() {
  // 先处理完全同名的重复条目：同名只保留一个（进度数据本就共享一份）。
  // 保留 createdAt 更晚的那个（更可能是最近在用的账号）。
  const byName = new Map<string, User>();
  for (const u of users) {
    const existing = byName.get(u.username);
    if (!existing || u.createdAt > existing.createdAt) byName.set(u.username, u);
  }
  const unique = [...byName.values()];
  let changed = unique.length !== users.length;
  users = unique;

  // 再处理大小写变体：按小写归一化分组，每组保留进度更多的那份。
  const groups = new Map<string, User[]>();
  for (const u of users) {
    const norm = u.username.toLowerCase();
    const arr = groups.get(norm) ?? [];
    arr.push(u);
    groups.set(norm, arr);
  }

  const removeNames = new Set<string>();

  for (const [norm, group] of groups) {
    if (group.length <= 1) continue;
    const scored = group.map((u) => ({ u, score: progressScore(u.username) }));
    scored.sort((a, b) => {
      const aCanon = a.u.username === norm ? 1 : 0;
      const bCanon = b.u.username === norm ? 1 : 0;
      if (aCanon !== bCanon) return bCanon - aCanon;
      return b.score - a.score;
    });
    for (const { u } of scored.slice(1)) {
      removeNames.add(u.username);
      changed = true;
    }
  }

  if (!changed) return;
  for (const name of removeNames) removeUserData(name);
  users = users.filter((u) => !removeNames.has(u.username));
  persist();
}

/** 首次运行时写入两个默认账号（jingxuan / jingchen，口令 123456）。 */
export async function initAuth() {
  if (ready) return;
  users = readUsers();
  if (!users.length) {
    for (const d of DEFAULT_USERS) users.push(await makeUser(d.username, d.nickname, d.password));
    persist();
  }
  dedupeUsers();
  currentName = readSession();
  if (currentName && !users.some((u) => u.username === currentName)) currentName = null;
  ready = true;
  emit();
}

/* ---------- 校验 ---------- */

const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

export function validateUsername(v: string): string | null {
  if (!v) return "请填写用户名。";
  if (!USERNAME_RE.test(v)) return "用户名需 3–20 位，只能用字母、数字和下划线。";
  return null;
}
export function validateNickname(v: string): string | null {
  if (!v.trim()) return "请填写昵称。";
  if (v.trim().length > 12) return "昵称最多 12 个字。";
  return null;
}
export function validatePassword(v: string): string | null {
  if (!v) return "请填写密码。";
  if (v.length < 6) return "密码至少 6 位。";
  if (v.length > 64) return "密码太长了。";
  return null;
}

/* ---------- 账号操作 ---------- */

export async function signIn(username: string, password: string): Promise<AuthResult> {
  const name = username.trim().toLowerCase();
  const user = users.find((u) => u.username === name);
  if (!user) return { ok: false, error: "没有这个用户。" };
  const hash = await hashPassword(password, user.salt);
  if (hash !== user.hash) return { ok: false, error: "密码不对，再试一次。" };
  currentName = name;
  persist();
  lastTouch = Date.now();
  writeSession(name);
  emit();
  return { ok: true };
}

export function signOut() {
  currentName = null;
  writeSession(null);
  emit();
}

let lastTouch = 0;

/** 有交互时把登录有效期往后延 30 分钟（每分钟最多写一次）。 */
export function touchSession() {
  if (!currentName) return;
  const now = Date.now();
  if (now - lastTouch < 60_000) return;
  lastTouch = now;
  writeSession(currentName);
}

/** 回到页面时检查：超过 30 分钟没访问就退出，否则续期。 */
export function resumeSession() {
  if (!currentName) return;
  if (!readSession()) {
    signOut();
    return;
  }
  lastTouch = Date.now();
  writeSession(currentName);
}

export async function createUser(input: { username: string; nickname: string; password: string }): Promise<AuthResult> {
  const username = input.username.trim().toLowerCase();
  const nickname = input.nickname.trim() || username;
  const err = validateUsername(username) ?? validateNickname(nickname) ?? validatePassword(input.password);
  if (err) return { ok: false, error: err };
  if (users.some((u) => u.username === username)) return { ok: false, error: "这个用户名已经被占用了。" };
  if (users.length >= 20) return { ok: false, error: "本机账号太多了（上限 20 个）。" };
  users = [...users, await makeUser(username, nickname, input.password)];
  persist();
  emit();
  return { ok: true };
}

export function renameUser(nickname: string): AuthResult {
  const user = users.find((u) => u.username === currentName);
  if (!user) return { ok: false, error: "请先登录。" };
  const name = nickname.trim();
  const err = validateNickname(name);
  if (err) return { ok: false, error: err };
  users = users.map((u) => (u.username === user.username ? { ...u, nickname: name } : u));
  persist();
  emit();
  return { ok: true };
}

export async function changePassword(oldPassword: string, newPassword: string): Promise<AuthResult> {
  const user = users.find((u) => u.username === currentName);
  if (!user) return { ok: false, error: "请先登录。" };
  const oldHash = await hashPassword(oldPassword, user.salt);
  if (oldHash !== user.hash) return { ok: false, error: "原密码不对。" };
  const err = validatePassword(newPassword);
  if (err) return { ok: false, error: err };
  const salt = newSalt();
  const hash = await hashPassword(newPassword, salt);
  users = users.map((u) => (u.username === user.username ? { ...u, salt, hash } : u));
  persist();
  emit();
  return { ok: true };
}

/* ---------- React ---------- */

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useAuth() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
}
