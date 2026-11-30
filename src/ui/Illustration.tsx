import { useState } from "react";

const HUES = ["#C4573A", "#7F9B77", "#D9A03A", "#5F7FA3", "#A86B8C", "#4E7C76"];

/** Square illustration with a typographic plate as an intentional fallback. */
export function Illustration({
  src,
  word,
  topic = 0,
  className = "",
  eager = false,
  alt,
}: {
  src: string | null;
  word: string;
  topic?: number;
  className?: string;
  eager?: boolean;
  alt?: string;
}) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const showImg = src && state !== "error";
  return (
    <figure className={`illo ${showImg && state === "ok" ? "is-loaded" : ""} ${className}`} aria-label={showImg ? undefined : `${word}：联想图研发中`}>
      {showImg ? (
        <img
          src={src}
          alt={alt ?? ""}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={() => setState("ok")}
          onError={() => setState("error")}
        />
      ) : (
        <div className="plate plate-pending" style={{ "--hue": HUES[topic % HUES.length] } as React.CSSProperties} aria-hidden="true">
          <svg className="plate-glyph" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <rect x="8" y="12" width="48" height="40" rx="6" />
            <path d="M8 43l13-12 10 9 8-7 17 13" />
            <circle cx="43" cy="23" r="4" />
          </svg>
          <span className="plate-note">联想图研发中</span>
        </div>
      )}
    </figure>
  );
}
