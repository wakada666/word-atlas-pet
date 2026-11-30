import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { store } from "../store/store";
import type { Personality } from "./engine";
import { loadPetLines, pickLine, type LineCategory } from "./lines";

/** 宠物身边的气泡：显示一句台词，几秒后淡出；有预合成语音就同步朗读。 */
export function SpeechBubble({ host, personality }: { host: HTMLElement | null; personality: Personality }) {
  const [line, setLine] = useState<string | null>(null);
  const hideTimer = useRef(0);
  const idleTimer = useRef(0);
  const voiceAudio = useRef<HTMLAudioElement | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);
  const personalityRef = useRef(personality);
  hostRef.current = host;
  personalityRef.current = personality;

  const speak = (voice: string | null) => {
    if (!voice) return;
    try {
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
    hideTimer.current = window.setTimeout(() => setLine(null), ms);
  };

  // 闲时定时器：12–20 秒随机来一句。抽成独立函数，供事件说话时重置。
  const scheduleIdle = useRef<() => void>(() => {});
  scheduleIdle.current = () => {
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => {
      const l = pickLine(personalityRef.current, "idle");
      if (l) show(l.text, l.voice, 3600);
      scheduleIdle.current();
    }, 45000 + Math.random() * 45000);
  };

  // 加载台词库；订阅答题对错/升级/喂食的说话事件。
  useEffect(() => {
    void loadPetLines();
    const off = store.onSay((l) => {
      show(l.text, l.voice);
      // 事件说话（答题/升级/喂食）时重置闲时定时器，避免两句重叠。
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
