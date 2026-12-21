"use client";

import { useEffect, useState } from "react";
import { createReport, observations } from "../lib/report";
import { measure, units } from "../lib/geometry.mjs";
import { classes, colors } from "../lib/api";
import { exportReport, maskImage, modelLabel, percent } from "../lib/analysis";

export function AnalysisViewer({
  original,
  result,
  mask = maskImage(result),
  overlay = "data:image/png;base64," + result.overlay_base64,
}) {
  const [view, setView] = useState("overlay");
  const [opacity, setOpacity] = useState(55);
  const [split, setSplit] = useState(50);
  const [aspectRatio, setAspectRatio] = useState(1);
  const modes = [
    ["overlay", "Overlay"],
    ["split", "Swipe"],
    ["mask", "Mask"],
    ["original", "Original"],
  ];

  return (
    <section className="card analysis-result">
      <header className="result-heading">
        <h3>{modelLabel(result)}</h3>
        <p>
          {percent(result.confidence)} mean confidence{" "}
          <span aria-hidden="true">·</span>{" "}
          {Math.round(result.inference_ms).toLocaleString()} ms
        </p>
      </header>
      <div className="view-tabs" role="group" aria-label="Image view">
        {modes.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="image-viewport"
        style={{ "--split": split + "%", aspectRatio }}
      >
        <img
          src={original}
          hidden={view === "mask"}
          alt="Original imagery"
          onLoad={({ currentTarget: image }) =>
            setAspectRatio(image.naturalWidth / image.naturalHeight)
          }
        />
        {view !== "original" && (
          <img
            className="image-mask"
            src={mask}
            alt="Land-cover mask"
            style={{
              opacity: view === "overlay" ? opacity / 100 : 1,
              clipPath:
                view === "split" ? `inset(0 ${100 - split}% 0 0)` : undefined,
            }}
          />
        )}
        {view === "split" && (
          <span className="swipe-divider" aria-hidden="true" />
        )}
      </div>
      {view === "overlay" && (
        <label className="range-control">
          <span>
            Mask opacity <output>{opacity}%</output>
          </span>
          <input
            type="range"
            min="0"
            max="100"
            value={opacity}
            onChange={(event) => setOpacity(Number(event.target.value))}
          />
        </label>
      )}
      {view === "split" && (
        <label className="range-control">
          <span>
            Swipe between mask and original <output>{split}%</output>
          </span>
          <input
            type="range"
            min="0"
            max="100"
            value={split}
            onChange={(event) => setSplit(Number(event.target.value))}
          />
        </label>
      )}
      <div className="actions result-downloads">
        <a
          className="button secondary"
          download={(result.model_id || "deepglobe") + "-mask.png"}
          href={mask}
        >
          Mask PNG
        </a>
        <a
          className="button secondary"
          download={(result.model_id || "deepglobe") + "-overlay.png"}
          href={overlay}
        >
          Overlay PNG
        </a>
      </div>
    </section>
  );
}

export function ClassBreakdown({ runs, agreement, change, project }) {
  const results = runs.map((run) => run.result);
  const [first, second] = results;
  const [area, setArea] = useState("");
  const [unit, setUnit] = useState("ha");
  const [study, setStudy] = useState(null);
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => setStudy(JSON.parse(sessionStorage.getItem("study") || "null")),
    [],
  );
  const notes = observations(runs);
  const hectares = Number(area);
  const valid =
    Number.isFinite(hectares) && hectares > 0 && hectares <= 51010000000;
  async function report() {
    setBusy(true);
    setError("");
    try {
      await createReport({
        runs,
        hectares: valid ? hectares : null,
        project,
        location,
        notes,
        change,
      });
    } catch {
      setError(
        "Report could not be generated. Check that the saved images are available.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card class-breakdown">
      <div className="section-heading">
        <div>
          <h2>Land-cover breakdown</h2>
          {agreement != null && (
            <p className="muted">Pixel agreement on the smaller mask grid</p>
          )}
        </div>
        {agreement != null && (
          <strong className="agreement">{percent(agreement)}</strong>
        )}
      </div>
      <div className="observations">
        <h3>What the model found</h3>
        {notes.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        <small>
          These estimates need local verification. Confidence measures how
          strongly the model favors its predictions.
        </small>
      </div>
      {study && (
        <div className="actions">
          <button
            className="secondary compact"
            onClick={() => {
              setArea(String(study.hectares));
              setLocation(study.name);
            }}
          >
            Use matching map area · {measure(study.hectares, "ha")}
          </button>
          <small>
            Apply only if the full image matches your drawn boundary.
          </small>
        </div>
      )}
      <label>
        Location for report
        <input
          maxLength={75}
          value={location}
          placeholder="Optional location"
          onChange={(e) => setLocation(e.target.value)}
        />
      </label>
      <label>
        Scene area in hectares (optional)
        <input
          type="number"
          step="any"
          min="0"
          placeholder="Enter surveyed area"
          value={area}
          onChange={(event) => setArea(event.target.value)}
        />
      </label>
      {area && !valid && (
        <p role="alert">
          Enter a positive area within the surface area of Earth.
        </p>
      )}
      {valid && (
        <label>
          Show areas in
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>
            {Object.keys(units).map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      )}
      <div className="actions">
        <button disabled={busy || Boolean(area && !valid)} onClick={report}>
          {busy ? "Preparing PDF…" : "Download PDF"}
        </button>
        {valid && (
          <button
            className="secondary compact"
            onClick={() => exportReport(runs, hectares)}
          >
            Export area CSV
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="muted">
        Use the full image footprint with equal-area pixels. Estimates multiply
        predicted share by the area you enter.
      </p>
      <div className="table-scroll">
        <table className="distribution-table">
          <thead>
            <tr>
              <th scope="col">Class</th>
              <th scope="col">{runs[0].date || modelLabel(first)}</th>
              {second && (
                <>
                  <th scope="col">{runs[1].date || modelLabel(second)}</th>
                  <th scope="col">Difference</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {classes.map((name, index) => {
              const change = second
                ? (second.distribution[index] - first.distribution[index]) * 100
                : 0;
              const displayedChange = change.toFixed(1);
              return (
                <tr key={name}>
                  <th scope="row">
                    <span
                      className="class-swatch"
                      style={{ background: colors[index] }}
                    />
                    {name}
                  </th>
                  {results.map((result, i) => (
                    <td key={runs[i].id}>
                      <span className="share-value">
                        {percent(result.distribution[index])}
                      </span>
                      {valid && (
                        <div>
                          {measure(hectares * result.distribution[index], unit)}
                        </div>
                      )}
                      <div aria-hidden="true" className="share-track">
                        <span
                          style={{
                            width: percent(result.distribution[index]),
                            background: colors[index],
                          }}
                        />
                      </div>
                    </td>
                  ))}
                  {second && (
                    <td>
                      {Number(displayedChange) > 0 ? "+" : ""}
                      {Number(displayedChange).toFixed(1)} pp
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
