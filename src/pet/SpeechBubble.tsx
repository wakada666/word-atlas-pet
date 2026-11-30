import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { store } from "../store/store";
import type { Personality } from "./engine";
import { loadPetLines, pickLine, type LineCategory } from "./lines";

/** 宠物身边的气泡：显示一句台词，几秒后淡出。挂到悬浮宠物容器上，拖拽时跟随。 */
export function SpeechBubble({ host, personality }: { host: HTMLElement | null; personality: Personality }) {
  const [line, setLine] = useState<string | null>(null);
  const hideTimer = useRef(0);
  const idleTimer = useRef(0);
  const hostRef = useRef<HTMLElement | null>(null);
  const personalityRef = useRef(personality);
  hostRef.current = host;
  personalityRef.current = personality;

  const show = (text: string, ms = 3200) => {
    setLine(text);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setLine(null), ms);
  };

  // 加载台词库；订阅答题对错/升级/喂食的说话事件。
  useEffect(() => {
    void loadPetLines();
    const off = store.onSay((l) => show(l));
    return () => {
      off();
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(idleTimer.current);
    };
  }, []);

  // 闲时按当前性格随机来一句俏皮话。
  useEffect(() => {
    const schedule = () => {
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        const l = pickLine(personalityRef.current, "idle");
        if (l) show(l, 3600);
        schedule();
      }, 12000 + Math.random() * 8000);
    };
    schedule();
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
