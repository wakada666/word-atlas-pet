import { ChevronDown, Download, RotateCcw, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { DATASETS, type DatasetKey } from "../atlas/datasets";
import { signOut, useAuth } from "../store/auth";
import { isMastered } from "../store/srs";
import { activeUsername, dayKey, exportBackup, flush, importBackup, progressSummary, resetProgress, store, useStore, type Settings } from "../store/store";
import { CreateUserForm, PasswordForm, RenameForm } from "../ui/AccountForms";
import { toast } from "../ui/Toast";
import { streakOf } from "./Today";

export function Me({ privateAvailable }: { privateAvailable: boolean }) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const saveError = useStore((s) => s.saveError);
  const file = useRef<HTMLInputElement>(null);
  const { current, users } = useAuth();
  const [editing, setEditing] = useState<"none" | "nickname" | "password" | "create">("none");
  const [datasetsOpen, setDatasetsOpen] = useState(false);

  const stats = useMemo(() => {
    const cards = Object.values(progress.cards);
    const days = Object.values(progress.days);
    const r = days.reduce((n, d) => n + d.r, 0);
    const c = days.reduce((n, d) => n + d.c, 0);
    const t = days.reduce((n, d) => n + d.t, 0);
    const now = Date.now();
    const forecast = Array.from({ length: 7 }, (_, i) => {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() + i);
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      return cards.filter((x) => (i === 0 ? x.due <= end.getTime() : x.due >= start.getTime() && x.due <= end.getTime())).length;
    });
    void now;
    return { learned: cards.length, mastered: cards.filter(isMastered).length, reviews: r, accuracy: r ? Math.round((c / r) * 100) : 0, minutes: Math.round(t / 60), forecast };
  }, [progress]);

  const set = (patch: Partial<Settings>) => store.settings(patch);
  const download = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `word-atlas-backup-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const restore = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) return toast("文件太大，不像是学习备份。", "warn");
    const r = importBackup(await f.text());
    toast(r.ok ? `已恢复 ${r.cards} 个词的记忆` : r.error, r.ok ? "ok" : "warn");
  };
  const maxF = Math.max(1, ...stats.forecast);

  return (
    <div className="page me">
      <header className="page-head">
        <p className="eyebrow">我的</p>
        <h1 className="display">你的星空</h1>
      </header>

      <section className="stat-strip">
        <div>
          <dt>连续学习</dt>
          <dd>
            {streakOf(progress.days)}
            <small>天</small>
          </dd>
        </div>
        <div>
          <dt>已点亮</dt>
          <dd>{stats.learned.toLocaleString()}</dd>
        </div>
        <div>
          <dt>长期记住</dt>
          <dd>{stats.mastered.toLocaleString()}</dd>
        </div>
        <div>
          <dt>首次正确率</dt>
          <dd>
            {stats.accuracy}
            <small>%</small>
          </dd>
        </div>
        <div>
          <dt>学习时长</dt>
          <dd>
            {stats.minutes}
            <small>分钟</small>
          </dd>
        </div>
      </section>

      <div className="me-grid">
        <section className="panel account">
          <h3 className="eyebrow">账号</h3>
          <div className="account-head">
            <span className="avatar avatar-lg">{current?.nickname.slice(0, 1)}</span>
            <div className="account-id">
              <b>{current?.nickname}</b>
              <small>@{current?.username} · 用户名不可修改</small>
            </div>
          </div>
          <div className="account-actions">
            <button className="btn btn-ghost" onClick={() => setEditing(editing === "nickname" ? "none" : "nickname")}>
              修改昵称
            </button>
            <button className="btn btn-ghost" onClick={() => setEditing(editing === "password" ? "none" : "password")}>
              修改密码
            </button>
            <button className="btn btn-ghost" onClick={() => setEditing(editing === "create" ? "none" : "create")}>
              新建用户
            </button>
            <button
              className="btn btn-ghost btn-danger"
              onClick={() => {
                flush();
                signOut();
              }}
            >
              退出登录
            </button>
          </div>
          {editing !== "none" && (
            <div className="account-editor">
              {editing === "nickname" && <RenameForm onDone={(m) => { toast(m); setEditing("none"); }} />}
              {editing === "password" && <PasswordForm onDone={(m) => { toast(m); setEditing("none"); }} />}
              {editing === "create" && <CreateUserForm onDone={(m) => { toast(m); setEditing("none"); }} />}
            </div>
          )}
          <p className="muted">本机共 {users.length} 个账号。各自有独立的学习曲线、词库设置和宠物；换账号请先退出登录。</p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">词库</h3>
          <p className="muted">进度按「用户 + 词库」分别保存：换词库会从头开始，但原来的进度不会丢，换回来就能看到。</p>
          {(() => {
            const renderItem = (key: DatasetKey, label: string, hint: string, id?: string) => {
              const on = settings.dataset === key;
              const sum = id ? (on ? { seen: stats.learned, mastered: stats.mastered } : progressSummary(activeUsername(), id)) : null;
              const count = id ? atlas.count.toLocaleString() : "";
              return (
                <button key={key} className={`dataset-item ${on ? "is-on" : ""}`} onClick={() => set({ dataset: key })} aria-pressed={on}>
                  <span>
                    <b>{label}</b>
                    <small>{hint}</small>
                    {id && (
                      <small className="dataset-progress">
                        {sum && sum.seen > 0 ? `已学 ${sum.seen} 词 · 长期记住 ${sum.mastered}` : "还没有学习记录"}
                      </small>
                    )}
                  </span>
                  <em>{on ? `当前 · ${count} 词` : "切换"}</em>
                </button>
              );
            };
            const currentKey = settings.dataset;
            const currentOpt = DATASETS.find((d) => d.key === currentKey);
            const showCurrent = currentOpt ? renderItem(currentOpt.key, currentOpt.label, currentOpt.hint, currentOpt.id) : null;
            const privateItem = privateAvailable
              ? renderItem("private", "私人 8000", "仅本机开发服务器可用")
              : null;
            return (
              <div className={`dataset-box ${datasetsOpen ? "is-open" : ""}`}>
                <div className="dataset-list">
                  {datasetsOpen ? (
                    <>
                      {DATASETS.map((d) => renderItem(d.key, d.label, d.hint, d.id))}
                      {privateItem}
                    </>
                  ) : (
                    <>
                      {showCurrent ?? privateItem}
                    </>
                  )}
                </div>
                <button
                  className="dataset-toggle"
                  onClick={() => setDatasetsOpen((v) => !v)}
                  aria-expanded={datasetsOpen}
                >
                  <ChevronDown size={16} className={datasetsOpen ? "is-open" : ""} />
                  {datasetsOpen ? "收起词库列表" : "展开全部词库"}
                </button>
              </div>
            );
          })()}
        </section>

        <section className="panel">
          <h3 className="eyebrow">过去 20 周</h3>
          <Heatmap days={progress.days} />
          <p className="muted">一格是一天，颜色越深，那天答得越多。「长期记住」指记忆稳定度超过 21 天。</p>
        </section>

        <section className="panel">
          <h3 className="eyebrow">未来 7 天的复习量</h3>
          <ol className="forecast">
            {stats.forecast.map((n, i) => (
              <li key={i}>
                <span style={{ height: `${(n / maxF) * 100}%` }} />
                <b>{n}</b>
                <small>{i === 0 ? "今天" : i === 1 ? "明天" : `+${i}`}</small>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel settings">
          <h3 className="eyebrow">学习设置</h3>
          <Field label="每日新词" hint="复习不设上限，算法只安排快要遗忘的词。">
            <div className="segmented">
              {[5, 10, 15, 20, 30].map((n) => (
                <button key={n} className={settings.dailyNew === n ? "is-on" : ""} onClick={() => set({ dailyNew: n })}>
                  {n}
                </button>
              ))}
            </div>
          </Field>
          <Field label="从哪个难度开始" hint="跳过已经熟悉的低级别词。">
            <div className="segmented">
              {atlas.cefr.map((l, i) => (
                <button key={l} className={settings.startLevel === i ? "is-on" : ""} onClick={() => set({ startLevel: i })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Field label="目标记忆率" hint="越高复习越频繁。90% 是大多数人的甜点。">
            <div className="segmented">
              {[0.85, 0.9, 0.95].map((n) => (
                <button key={n} className={settings.retention === n ? "is-on" : ""} onClick={() => set({ retention: n })}>
                  {Math.round(n * 100)}%
                </button>
              ))}
            </div>
          </Field>
          <Field label="发音">
            <div className="segmented">
              <button className={settings.accent === "uk" ? "is-on" : ""} onClick={() => set({ accent: "uk" })}>
                英式
              </button>
              <button className={settings.accent === "us" ? "is-on" : ""} onClick={() => set({ accent: "us" })}>
                美式
              </button>
            </div>
          </Field>
          <Field label="外观">
            <div className="segmented">
              {(
                [
                  ["system", "跟随系统"],
                  ["light", "浅色"],
                  ["dark", "深色"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={settings.theme === k ? "is-on" : ""} onClick={() => set({ theme: k })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Toggle label="自动播放发音" on={settings.autoplay} set={(v) => set({ autoplay: v })} />
          <Toggle label="界面音效" on={settings.sfx} set={(v) => set({ sfx: v })} />
          <Toggle label="开屏动画（每天一次）" on={settings.splash} set={(v) => set({ splash: v })} />
          <Toggle label="复习时加入拼写题" on={settings.spell} set={(v) => set({ spell: v })} />
          <Toggle label="开启专项训练" on={settings.drill} set={(v) => set({ drill: v })} />
        </section>

        <section className="panel">
          <h3 className="eyebrow">数据</h3>
          <p className="muted">进度只存在这台设备的浏览器里，并按账号分开保存：没有服务器同步。换设备时，导出备份再导入即可。</p>
          {saveError && <p className="warn-text">浏览器拒绝保存（可能是隐私模式或空间已满）。请尽快导出备份。</p>}
          <div className="data-actions">
            <button className="btn btn-ghost" onClick={download}>
              <Download size={18} /> 导出备份
            </button>
            <button className="btn btn-ghost" onClick={() => file.current?.click()}>
              <Upload size={18} /> 导入备份
            </button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0]).finally(() => (e.target.value = ""))} />
            <button
              className="btn btn-ghost btn-danger"
              onClick={() => {
                if (confirm("确定清空这个词库的全部学习记录？此操作无法撤销，建议先导出备份。")) {
                  resetProgress();
                  toast("学习记录已清空");
                }
              }}
            >
              <RotateCcw size={18} /> 清空记录
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="field toggle">
      <b>{label}</b>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

function Heatmap({ days }: { days: Record<string, { r: number }> }) {
  const weeks = 20;
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - (weeks * 7 - 1) - end.getDay());
  const cells: { k: string; v: number; future: boolean }[] = [];
  const d = new Date(start);
  for (let i = 0; i < (weeks + 1) * 7; i++) {
    const k = dayKey(d);
    cells.push({ k, v: days[k]?.r ?? 0, future: d > end });
    d.setDate(d.getDate() + 1);
  }
  const lvl = (v: number) => (v === 0 ? 0 : v < 10 ? 1 : v < 25 ? 2 : v < 50 ? 3 : 4);
  return (
    <div className="heatmap" role="img" aria-label="学习热力图">
      {cells.map((c) => (
        <span key={c.k} className={`h${c.future ? "x" : lvl(c.v)}`} title={`${c.k} · ${c.v} 题`} />
      ))}
    </div>
  );
}
