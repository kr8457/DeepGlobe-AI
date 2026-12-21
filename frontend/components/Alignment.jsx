"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { identity, prepare, warp, jpeg } from "../lib/registration.mjs";

export default function Alignment({ files, crops, onReady, onAdjust }) {
  const [base, setBase] = useState(null);
  const [pose, setPose] = useState(identity);
  const [opacity, setOpacity] = useState(50);
  const [status, setStatus] = useState("");
  const [matching, setMatching] = useState(false);
  const view = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function start() {
      setMatching(true);
      setBase(null);
      setPose(identity);
      setStatus("Preparing common image size…");
      try {
        const pair = await prepare(files, crops);
        if (signal.aborted) return;
        setBase(pair);
        setStatus("Matching landmarks with OpenCV…");
        const form = new FormData();
        form.append("before", await jpeg(pair[0]), "before.jpg");
        form.append("after", await jpeg(pair[1]), "after.jpg");
        const match = await api("/compare/align", {
          method: "POST",
          body: form,
          signal,
        });
        if (signal.aborted) return;
        if (match.matched) {
          setPose(match);
          setStatus(
            match.inliers +
              " matching features. Check roads and buildings before proceeding.",
          );
        } else
          setStatus(
            "No reliable match. Check the centered preview and adjust the later image manually.",
          );
      } catch (err) {
        if (!signal.aborted)
          setStatus(
            err.message + " If a preview is available, align it manually.",
          );
      } finally {
        if (!signal.aborted) setMatching(false);
      }
    }
    start();
    return () => controller.abort();
  }, [files, crops]);

  const [ready, setReady] = useState(null);
  useEffect(() => {
    if (!base || matching) {
      setReady(null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const { out, box } = warp(base[1], pose);
      setReady({ out, box });
      onReady({ first: base[0], second: out, box });
    });
    return () => cancelAnimationFrame(frame);
  }, [base, matching, pose, onReady]);

  useEffect(() => {
    if (!ready || !view.current) return;
    const { out, box } = ready;
    const ctx = view.current.getContext("2d");
    ctx.drawImage(base[0], 0, 0);
    ctx.globalAlpha = opacity / 100;
    ctx.drawImage(out, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(0,0,0,.58)";
    ctx.beginPath();
    ctx.rect(0, 0, out.width, out.height);
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.fill("evenodd");
    ctx.strokeStyle = "#d8ed9b";
    ctx.lineWidth = 4;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
  }, [base, ready, opacity]);

  function adjust(next) {
    if (view.current?.closest("fieldset")?.disabled) return;
    onAdjust();
    setPose({ ...next });
  }
  const w = base?.[0].width,
    h = base?.[0].height;
  return (
    <section className="card">
      <h2>Check alignment</h2>
      <p role="status">{status}</p>
      {ready && base && (
        <div className="registration">
          <div>
            <canvas
              ref={view}
              width={w}
              height={h}
              aria-label="Alignment preview. Drag the later image to match landmarks."
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, pose };
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onPointerMove={(e) => {
                const start = drag.current;
                if (!start) return;
                const scale = w / e.currentTarget.clientWidth;
                adjust({
                  ...start.pose,
                  x: Math.round(
                    Math.max(
                      -w,
                      Math.min(w, start.pose.x + (e.clientX - start.x) * scale),
                    ),
                  ),
                  y: Math.round(
                    Math.max(
                      -h,
                      Math.min(h, start.pose.y + (e.clientY - start.y) * scale),
                    ),
                  ),
                });
              }}
            />
            <label>
              Later image opacity · {opacity}%
              <input
                type="range"
                min="0"
                max="100"
                value={opacity}
                onChange={(e) => setOpacity(+e.target.value)}
              />
            </label>
            <p className="muted">
              Drag the later image. Only the outlined rectangle is analyzed. The
              shaded borders are excluded.
            </p>
          </div>
          <div>
            <p>
              Matched size {w} × {h} px
              <br />
              Shared crop {ready.box.w} × {ready.box.h} px
            </p>
            {[
              ["zoom", "Zoom", 0.5, 2, 0.005],
              ["angle", "Rotation (°)", -35, 35, 0.1],
              ["x", "Horizontal (px)", -w, w, 1],
              ["y", "Vertical (px)", -h, h, 1],
            ].map(([key, label, min, max, step]) => (
              <label key={key}>
                {label} · {Number(pose[key].toFixed(3))}
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={pose[key]}
                  onChange={(e) => adjust({ ...pose, [key]: +e.target.value })}
                />
              </label>
            ))}
            <button
              type="button"
              className="secondary"
              onClick={() => adjust(identity)}
            >
              Reset alignment
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
