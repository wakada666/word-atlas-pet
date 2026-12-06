import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { store, type SayLine } from "../store/store";
import type { Personality } from "./engine";
import { loadPetLines, pickLine, type LineCategory } from "./lines";

/** 低优先级台词的最短展示时长：期间只允许更高优先级的新台词顶替。 */
const MIN_SHOW_MS = 2000;

/** 所有事件类发言（升级/喂食/答题对错）的统一冷却：30 秒内不再重复出声。 */
const EVENT_COOLDOWN_MS = 30000;

/** 宠物身边的气泡：显示一句台词，几秒后淡出；有预合成语音就同步朗读。 */
export function SpeechBubble({ host, personality }: { host: HTMLElement | null; personality: Personality }) {
  const [line, setLine] = useState<string | null>(null);
  const hideTimer = useRef(0);
  const idleTimer = useRef(0);
  const voiceAudio = useRef<HTMLAudioElement | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);
  const personalityRef = useRef(personality);
  // 当前展示句的优先级与展示起始时间，用于判断新句能否顶替。
  const current = useRef<{ priority: number; at: number }>({ priority: -1, at: 0 });
  // 上次事件类发言（升级/喂食/答题对错）的时间戳，用于统一 30 秒冷却。
  const lastEventSay = useRef(0);
  hostRef.current = host;
  personalityRef.current = personality;

  const speak = (voice: string | null) => {
    if (!voice) return;
    // 宠物语音开关关闭时只显示文字，不朗读。
    if (!store.get().settings.petVoice) return;
    try {
      // 停止上一段语音，避免新旧语音叠加。
      voiceAudio.current?.pause();
      const a = new Audio(voice);
      voiceAudio.current = a;
      void a.play().catch(() => {});
    } catch {
      /* 语音播放失败不影响文字气泡 */
    }
  };

  const show = (text: string, voice: string | null, ms = 3200) => {
    setLine(text);
    speak(voice);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      setLine(null);
      current.current = { priority: -1, at: 0 };
    }, ms);
  };

  /** 接收一条说话：低优先级在保护期内让位给更高优先级的已有台词。 */
  const accept = (l: SayLine) => {
    const now = performance.now();
    // 事件类发言（升级/喂食/答题对错，priority >= 2）统一 30 秒冷却；
    // 冷却期内一律不发，冷却过后仍按原优先级竞争展示。闲时台词(0)不受冷却限制。
    if (l.priority >= 2) {
      if (now - lastEventSay.current < EVENT_COOLDOWN_MS) return;
      lastEventSay.current = now;
    }
    const cur = current.current;
    const inProtection = cur.priority >= 0 && now - cur.at < MIN_SHOW_MS;
    if (inProtection && l.priority <= cur.priority) return; // 不打断已有高优先级台词
    current.current = { priority: l.priority, at: now };
    show(l.text, l.voice);
  };

  // 闲时定时器：45–90 秒随机来一句。抽成独立函数，供事件说话时重置。
  const scheduleIdle = useRef<() => void>(() => {});
  scheduleIdle.current = () => {
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      const l = pickLine(personalityRef.current, "idle");
      if (l) accept({ text: l.text, voice: l.voice, priority: 0 });
      scheduleIdle.current();
    }, 45000 + Math.random() * 45000);
  };

  // 加载台词库；订阅答题对错/升级/喂食的说话事件。
  useEffect(() => {
    void loadPetLines();
    const off = store.onSay((l) => {
      accept(l);
      // 事件说话（答题/升级/喂食）时重置闲时定时器，避免与闲时台词重叠。
      scheduleIdle.current();
    });
    return () => {
      off();
      voiceAudio.current?.pause();
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(idleTimer.current);
    };
  }, []);

  // 闲时按当前性格随机来一句俏皮话。
  useEffect(() => {
    scheduleIdle.current();
    return () => window.clearTimeout(idleTimer.current);
  }, []);

  if (!line) return null;
  const bubble = (
    <div className="pet-speech" role="status" aria-live="polite">
      <span>{line}</span>
    </div>
  );
  return hostRef.current ? createPortal(bubble, hostRef.current) : bubble;
}

export type { LineCategory };
