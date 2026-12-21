"use client";
import { useEffect, useMemo, useState } from "react";
import Alignment from "../../../components/Alignment";
import SatelliteComparison from "../../../components/SatelliteComparison";
import { clip, full } from "../../../lib/registration.mjs";
import { ModelSelect, useModels } from "../../../components/ModelSelect";
import { ErrorMessage } from "../../../components/UI";
import { ClassBreakdown } from "../../../components/AnalysisViewer";
import SceneSwipe from "../../../components/SceneSwipe";
import { api } from "../../../lib/api";
import { compareMasks, exportReport, percent } from "../../../lib/analysis";
import { useFetch } from "../../../hooks/useFetch";

function Scene({ label, value, update, crop, apply }) {
  return (
    <section className="card">
      <h2>{label}</h2>
      <label>
        Capture date
        <input
          type="date"
          value={value.date}
          required
          onChange={(e) => update({ date: e.target.value })}
        />
      </label>
      <label>
        Satellite image
        <input
          type="file"
          required
          accept="image/jpeg,image/png"
          onChange={(e) => {
            const file = e.target.files[0];
            update({ file, original: file && URL.createObjectURL(file) });
          }}
        />
      </label>
      {value.original && (
        <img
          className="scene-thumb"
          alt={label + " preview"}
          src={value.original}
        />
      )}
      {value.original && (
        <details>
          <summary>Trim screenshot edges</summary>
          <p className="muted">
            Remove toolbars or margins, then rematch the images.
          </p>
          <div className="crop-controls">
            {Object.keys(full).map((edge) => (
              <label key={edge}>
                {edge} %
                <input
                  type="number"
                  min="0"
                  max="45"
                  step="1"
                  value={crop[edge]}
                  onChange={(e) =>
                    apply({
                      ...crop,
                      [edge]: Math.max(
                        0,
                        Math.min(45, Math.round(Number(e.target.value))),
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export default function Change() {
  const [mode, setMode] = useState(null);
  useEffect(
    () =>
      setMode(
        new URLSearchParams(location.search).has("study")
          ? "satellite"
          : "manual",
      ),
    [],
  );
  return (
    <>
      <header className="workspace-header">
        <div>
          <h1>Compare two dates</h1>
          <p>
            Use satellite observations for a mapped area or compare your own
            images.
          </p>
        </div>
      </header>
      <div className="actions comparison-modes">
        {[
          ["satellite", "Satellite from map"],
          ["manual", "Upload images"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-pressed={mode === id}
            className={mode === id ? "" : "secondary"}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {mode && (
        <>
          <div hidden={mode !== "satellite"}>
            <SatelliteComparison />
          </div>
          <div hidden={mode !== "manual"}>
            <ManualComparison />
          </div>
        </>
      )}
    </>
  );
}

function ManualComparison() {
  const catalog = useModels();
  const projects = useFetch("/projects?limit=100");
  const [project, setProject] = useState("");
  const [scenes, setScenes] = useState([{ date: "" }, { date: "" }]);
  const [aligned, setAligned] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);
  const [before, after] = scenes;
  const files = useMemo(
    () => [before.file, after.file],
    [before.file, after.file],
  );
  const [crops, setCrops] = useState([full, full]);
  const [prepared, setPrepared] = useState(null);
  const [revision, setRevision] = useState(0);
  function adjust() {
    setPrepared(null);
    setAligned(false);
    setReport(null);
    setError("");
  }
  function trim(index, crop) {
    adjust();
    setCrops(crops.map((c, i) => (index === i ? crop : c)));
    setRevision((n) => n + 1);
  }
  useEffect(
    () => () => {
      if (before.original) URL.revokeObjectURL(before.original);
    },
    [before.original],
  );
  useEffect(
    () => () => {
      if (after.original) URL.revokeObjectURL(after.original);
    },
    [after.original],
  );
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("study")) {
      const id = JSON.parse(sessionStorage.getItem("study") || "null")?.project;
      if (projects.data?.some((p) => p.id === id)) setProject(id);
    }
  }, [projects.data]);

  function update(index, fields) {
    setScenes(scenes.map((s, i) => (i === index ? { ...s, ...fields } : s)));
    if ("file" in fields) trim(index, full);
    setReport(null);
    setError("");
  }

  async function analyze(e) {
    e.preventDefault();
    setError("");
    setReport(null);
    const runs = [];
    try {
      if (before.date >= after.date)
        throw Error("Choose an after date later than the before date.");
      if (!aligned || !prepared) throw Error("Confirm image alignment first.");
      const { first, second, box } = prepared;
      if (Math.min(box.w, box.h) < 32)
        throw Error("Increase the overlap before comparing.");
      for (const [i, { file, date }] of scenes.entries()) {
        setProgress("Analyzing " + date + "…");
        const form = new FormData();
        const filename =
          date +
          "_aligned_" +
          file.name.replace(/\.[^.]+$/, "").slice(-220) +
          ".png";
        const canvas = clip(i ? second : first, box);
        const original = canvas.toDataURL("image/png");
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        if (!blob) throw Error("Could not export the aligned image.");
        form.append("file", blob, filename);
        form.append("model_id", catalog.selected.id);
        if (project) form.append("project_id", project);
        const result = await api("/predict", { method: "POST", body: form });
        runs.push({
          id: result.id,
          filename,
          date,
          original,
          result,
          timestamp: new Date().toISOString(),
        });
      }
      if (runs[0].result.model_version !== runs[1].result.model_version)
        throw Error("The model changed during analysis. Run again.");
      const change = await compareMasks(runs[0].result, runs[1].result, true);
      setReport({ runs, change: { ...change, aspect: box.w / box.h } });
    } catch (err) {
      setError(
        err.message +
          (runs.length ? " Completed predictions are in History." : ""),
      );
    } finally {
      setProgress("");
    }
  }
  return (
    <>
      <p className="muted">
        Use two overhead views of the same place. Different sizes are fine. We
        resize and center-crop without stretching, then look for matching
        landmarks.
      </p>
      <form className="form-wide" onSubmit={analyze}>
        <fieldset
          disabled={!!progress}
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
        >
          <div className="grid">
            {scenes.map((s, i) => (
              <Scene
                key={i}
                value={s}
                label={i ? "After" : "Before"}
                update={(fields) => update(i, fields)}
                crop={crops[i]}
                apply={(c) => trim(i, c)}
              />
            ))}
          </div>
          {files.every(Boolean) && (
            <Alignment
              key={revision}
              files={files}
              crops={crops}
              onReady={setPrepared}
              onAdjust={adjust}
            />
          )}
          <div className="grid">
            <ModelSelect
              catalog={catalog}
              onChange={(id) => {
                catalog.select(id);
                setReport(null);
              }}
            />
            <label>
              Save both runs to
              <select
                value={project}
                onChange={(e) => {
                  setProject(e.target.value);
                  setReport(null);
                }}
              >
                <option value="">No project</option>
                {projects.data?.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ErrorMessage error={projects.error} />
          <label className="checkbox-row">
            <input
              type="checkbox"
              disabled={!prepared}
              required
              checked={aligned}
              onChange={(e) => {
                setAligned(e.target.checked);
                setReport(null);
              }}
            />
            I checked that landmarks line up inside the outline. Save these
            aligned crops in History.
          </label>
          <button disabled={!catalog.selected || !prepared}>
            {progress || "Detect changes"}
          </button>
        </fieldset>
        <ErrorMessage error={error} />
      </form>
      {report && (
        <section>
          <div className="section-heading results-header">
            <h2>{percent(report.change.share)} of pixels changed class</h2>
            <button
              className="secondary"
              onClick={() => exportReport(report.runs)}
            >
              Export CSV
            </button>
          </div>
          <p className="metric-warning">
            Pink pixels show differences between predictions. Season, image
            quality and model errors can all affect the result.
          </p>
          <div className="grid">
            <div className="card">
              <h3>Drag to compare</h3>
              <SceneSwipe
                before={report.runs[0].original}
                after={report.runs[1].original}
                left={before.date}
                right={after.date}
              />
            </div>
            <div className="card">
              <div className="section-heading">
                <h3>Changed pixels</h3>
                <a download="change-mask.png" href={report.change.src}>
                  Save PNG
                </a>
              </div>
              <img
                className="change-map"
                src={report.change.src}
                alt="Changed pixels in pink on a dark background"
                style={{ aspectRatio: report.change.aspect }}
              />
            </div>
          </div>
          <ClassBreakdown
            runs={report.runs}
            change={report.change}
            project={projects.data?.find((p) => p.id === project)?.title}
          />
        </section>
      )}
    </>
  );
}
