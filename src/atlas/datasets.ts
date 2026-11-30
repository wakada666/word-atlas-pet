export type DatasetKey =
  | "open"
  | "primary"
  | "junior"
  | "private"
  | "pep3"
  | "pep4"
  | "pep5"
  | "pep6"
  | "pep7"
  | "pep8"
  | "pep9";

export interface DatasetOption {
  key: DatasetKey;
  dir: string;
  /** 存档用的词库 ID，与该词库 index.json 的 id 一致。 */
  id: string;
  label: string;
  hint: string;
}

/** Static datasets shipped in `public/`. `private` is a dev-server-only extra. */
export const DATASETS: DatasetOption[] = [
  { key: "open", dir: "atlas", id: "word-atlas-open", label: "开放图鉴", hint: "雅思与通用英语词汇" },
  { key: "primary", dir: "atlas-primary", id: "word-atlas-primary", label: "小学词库", hint: "人教版小学 3–6 年级词表" },
  { key: "junior", dir: "atlas-junior", id: "word-atlas-junior", label: "初中词库", hint: "中考必备词汇" },
  { key: "pep3", dir: "local-atlas/pep-3", id: "word-atlas-pep-3", label: "三年级", hint: "人教版 PEP 三上 / 三下" },
  { key: "pep4", dir: "local-atlas/pep-4", id: "word-atlas-pep-4", label: "四年级", hint: "人教版 PEP 四上 / 四下" },
  { key: "pep5", dir: "local-atlas/pep-5", id: "word-atlas-pep-5", label: "五年级", hint: "人教版 PEP 五上 / 五下" },
  { key: "pep6", dir: "local-atlas/pep-6", id: "word-atlas-pep-6", label: "六年级", hint: "人教版 PEP 六上 / 六下" },
  { key: "pep7", dir: "local-atlas/pep-7", id: "word-atlas-pep-7", label: "七年级", hint: "人教版 PEP 七上 / 七下" },
  { key: "pep8", dir: "local-atlas/pep-8", id: "word-atlas-pep-8", label: "八年级", hint: "人教版 PEP 八上 / 八下" },
  { key: "pep9", dir: "local-atlas/pep-9", id: "word-atlas-pep-9", label: "九年级", hint: "人教版 PEP 九年级全册" },
];

export const datasetDir = (key: DatasetKey) => DATASETS.find((d) => d.key === key)?.dir ?? "atlas";
export const datasetId = (key: DatasetKey) => DATASETS.find((d) => d.key === key)?.id ?? "word-atlas-open";
