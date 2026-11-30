import { ArrowRight, Heart, Lock, Sparkles, Utensils } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { burst } from "../lib/burst";
import { go } from "../lib/router";
import { store, useStore } from "../store/store";
import { Sheet } from "../ui/Sheet";
import { DAILY_TARGET, fedToday, levelInfo, petMood, PERSONALITIES, type PetState } from "./engine";
import { PET_FORMS } from "./forms";
import { PetPreview } from "./PetPreview";
import { BASE_SKINS, SKIN_UNLOCK_STEP, UNLOCK_SKINS, isSkinUnlocked, skinById } from "./skins";
import type { PetAction } from "./sprite";

const MOOD_LABEL = { happy: "精神满满", ok: "还不错", hungry: "肚子有点饿了" };

export function PetSheet({ pet, open, onClose }: { pet: PetState; open: boolean; onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [action, setAction] = useState<PetAction>("idle");
  const petVoice = useStore((s) => s.settings.petVoice);
  const info = levelInfo(pet.xp);
  const fed = fedToday(pet);
  const mood = petMood(pet.satiety);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => setAction("idle"), [pet.skin]);

  const petIt = () => {
    const r = stage.current?.getBoundingClientRect();
    if (r) burst(r.left + r.width / 2, r.top + r.height / 2, 16);
    setAction("happy");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAction("idle"), 2400);
  };

  return (
    <Sheet open={open} onClose={onClose} label={`${pet.name} 的宠物面板`} className="pet-sheet">
      <div className="pet-sheet-head">
        <p className="eyebrow">我的宠物</p>
        <h2 className="display">
          {pet.name}
          <span className="chip">Lv.{pet.level}</span>
        </h2>
        <p className={`pet-mood mood-${mood}`}>
          {skinById(pet.skin).label} · {MOOD_LABEL[mood]}
        </p>
      </div>

      <div ref={stage} className={`pet-stage ${action === "happy" ? "is-petted" : ""}`}>
        <PetPreview skin={pet.skin} size={176} big />
      </div>

      <div className="pet-meters">
        <Meter label="饱腹" value={pet.satiety} max={100} tone={mood === "hungry" ? "warn" : "sage"} />
        <Meter label="今日新词" value={Math.min(fed, DAILY_TARGET)} max={DAILY_TARGET} tone="terra" note={`${fed}/${DAILY_TARGET}`} />
        <Meter label="经验" value={info.into} max={info.need} tone="sky" note={`${info.into}/${info.need}`} />
      </div>

      <dl className="pet-stats">
        <div>
          <dt>累计喂养</dt>
          <dd>{pet.totalWords} 词</dd>
        </div>
        <div>
          <dt>距离下一级</dt>
          <dd>{Math.max(0, info.need - info.into)} XP</dd>
        </div>
      </dl>

      <section className="pet-skins">
        <h3 className="eyebrow">对白语音</h3>
        <label className="field toggle">
          <b>播放宠物语音</b>
          <input type="checkbox" role="switch" checked={petVoice} onChange={(e) => store.settings({ petVoice: e.target.checked })} />
          <span className="switch" aria-hidden="true" />
        </label>
        <p className="muted">关闭后宠物说话只显示气泡文字，不再朗读配音。</p>

        <h3 className="eyebrow">性格</h3>
        <div className="pet-personality-grid">
          {PERSONALITIES.map((p) => (
            <button
              key={p.id}
              className={pet.personality === p.id ? "is-on" : ""}
              onClick={() => store.petPersonality(p.id)}
              aria-pressed={pet.personality === p.id}
            >
              <b>{p.label}</b>
              <small>{p.note}</small>
            </button>
          ))}
        </div>
        <p className="muted">性格决定宠物说话的语气与对白，随时可换。</p>

        <h3 className="eyebrow">基础形象</h3>
        <div className="pet-skin-grid">
          {BASE_SKINS.map((s) => (
            <button key={s.id} className={pet.skin === s.id ? "is-on" : ""} onClick={() => store.petSkin(s.id)} aria-pressed={pet.skin === s.id}>
              <span className="pet-skin-thumb">
                <PetPreview skin={s.id} size={54} />
              </span>
              <b>{s.label}</b>
              <small>{s.note}</small>
            </button>
          ))}
        </div>

        <h3 className="eyebrow">等级解锁</h3>
        <div className="pet-skin-grid">
          {UNLOCK_SKINS.map((s) => {
            const unlocked = isSkinUnlocked(s.id, pet.level);
            return (
              <button
                key={s.id}
                className={`${pet.skin === s.id ? "is-on" : ""} ${unlocked ? "" : "is-locked"}`}
                onClick={() => store.petSkin(s.id)}
                disabled={!unlocked}
                aria-pressed={pet.skin === s.id}
                aria-label={unlocked ? s.label : `${s.label}，Lv.${s.unlockLevel} 解锁`}
              >
                <span className="pet-skin-thumb">
                  <PetPreview skin={s.id} size={54} />
                  {unlocked ? null : <Lock className="pet-skin-lock" size={13} />}
                </span>
                <b>{s.label}</b>
                <small>{s.note}</small>
              </button>
            );
          })}
        </div>
        <p className="muted">宠物犬与多萝初始可用，可随时更换；其余形象每 {SKIN_UNLOCK_STEP} 级按顺序解锁一个，未解锁前只能在这里预览。</p>
      </section>

      <section className="pet-evo">
        <h3 className="eyebrow">进化</h3>
        <ul>
          {PET_FORMS.map((f) => {
            const current = f.id === pet.form;
            const unlocked = pet.level >= f.minLevel;
            return (
              <li key={f.id} className={`${current ? "is-current" : ""} ${unlocked && f.ready ? "is-ready" : ""}`}>
                <span className="pet-evo-icon">{current ? <Sparkles size={14} /> : unlocked && f.ready ? <Heart size={14} /> : <Lock size={13} />}</span>
                <b>{f.label}</b>
                <small>
                  Lv.{f.minLevel}
                  {f.note ? ` · ${f.note}` : ""}
                </small>
              </li>
            );
          })}
        </ul>
        <p className="muted">目前等级只改变体型，分支进化会逐步开放；忍犬将使用原创形象。</p>
      </section>

      <div className="pet-actions">
        <button className="btn btn-ghost" onClick={petIt}>
          <Heart size={17} /> 摸摸它
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            onClose();
            go({ page: "today" });
          }}
        >
          <Utensils size={17} /> 去喂它 <ArrowRight size={17} />
        </button>
      </div>
    </Sheet>
  );
}

function Meter({ label, value, max, tone, note }: { label: string; value: number; max: number; tone: "sage" | "terra" | "sky" | "warn"; note?: string }) {
  const pct = max ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={`pet-meter tone-${tone}`}>
      <div className="pet-meter-head">
        <span>{label}</span>
        <small>{note ?? `${Math.round(value)}%`}</small>
      </div>
      <div className="pet-meter-track">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
