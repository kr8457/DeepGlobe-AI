"use client";

import { useState } from "react";
import { ChevronsLeftRight } from "lucide-react";

export default function SceneSwipe({
  before,
  after,
  left,
  right,
  shade = false,
}) {
  const [position, setPosition] = useState(58);
  return (
    <div className="swipe" style={{ "--cut": position + "%" }}>
      <img
        src={before}
        alt={left}
        style={{ width: "100%" }}
        fetchPriority="high"
      />
      <img
        src={after}
        alt={right}
        style={{ width: "100%" }}
        className={shade ? "tinted" : ""}
      />
      <span className="badge">{left}</span>
      <span className="badge">{right}</span>
      <div className="grip">
        <ChevronsLeftRight size={22} />
      </div>
      <input
        type="range"
        aria-label="Reveal before or after"
        min="0"
        max="100"
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
      />
    </div>
  );
}
