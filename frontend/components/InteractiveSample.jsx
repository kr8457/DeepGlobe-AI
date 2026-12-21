"use client";

import { useState } from "react";
import SceneSwipe from "./SceneSwipe";
import { sampleImage, percent } from "../lib/analysis";
import { classes, colors } from "../lib/api";

// Pixel counts from the bundled 512 x 512 U-Net ResNet-50 sample mask.
const counts = [15217, 179884, 33192, 8727, 14772, 10352, 0];

export default function InteractiveSample() {
  const [area, setArea] = useState(100);
  return (
    <figure className="hero-image">
      <SceneSwipe
        before={sampleImage}
        after="/river-mask.png"
        left="Original"
        right="AI overlay"
        shade
      />
      <figcaption>
        Drag to compare · Illustrative scene · U-Net ResNet-50
      </figcaption>
      <div className="demo-area">
        <label>
          Try a scene area <output>{area} ha</output>
          <input
            type="range"
            min="10"
            max="1000"
            step="10"
            value={area}
            onChange={(e) => setArea(+e.target.value)}
          />
        </label>
        <div>
          {[1, 2, 4].map((i) => (
            <div key={i}>
              <span
                className="class-swatch"
                style={{ background: colors[i] }}
              />
              {classes[i]} · {percent(counts[i] / 262144)}
              <strong>{((area * counts[i]) / 262144).toFixed(1)} ha</strong>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
