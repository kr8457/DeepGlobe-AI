"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AnalysisViewer,
  ClassBreakdown,
} from "../../../components/AnalysisViewer";
import { ModelSelect, useModels } from "../../../components/ModelSelect";
import { ErrorMessage } from "../../../components/UI";
import { useFetch } from "../../../hooks/useFetch";
import {
  exportReport,
  maskAgreement,
  sampleImage,
} from "../../../lib/analysis";
import { api } from "../../../lib/api";

const maxSize = 20 * 1024 * 1024;

export default function Dashboard() {
  const catalog = useModels();
  const projects = useFetch("/projects?limit=100");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [compare, setCompare] = useState(false);
  const [secondId, setSecondId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [runs, setRuns] = useState([]);
  const [agreement, setAgreement] = useState(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState("");
  const [feedback, setFeedback] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);

  const alternatives = catalog.models.filter(
    (model) => model.id !== catalog.selected?.id,
  );
  const second =
    alternatives.find((model) => model.id === secondId) ?? alternatives[0];
  const busy = Boolean(progress);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const selectedProject = params.get("study")
      ? JSON.parse(sessionStorage.getItem("study") || "null")?.project
      : params.get("project");
    if (projects.data?.some((project) => project.id === selectedProject))
      setProjectId(selectedProject);
  }, [projects.data]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(next) {
    if (!next) return;
    if (
      !["image/jpeg", "image/png"].includes(next.type) ||
      !next.size ||
      next.size > maxSize
    ) {
      setError("Choose a JPEG or PNG image up to 20 MB.");
      return;
    }
    setFile(next);
    setRuns([]);
    setAgreement(null);
    setError("");
  }

  async function loadSample() {
    setError("");
    setProgress("Loading sample…");
    try {
      const response = await fetch(sampleImage);
      if (!response.ok) throw new Error("Sample image could not load.");
      const image = await response.blob();
      chooseFile(
        new File([image], "river-valley-sample.jpg", { type: image.type }),
      );
    } catch (error) {
      setError(error.message);
    } finally {
      setProgress("");
    }
  }

  async function predict(event) {
    event.preventDefault();
    if (!file || !catalog.selected || busy) return;
    const models =
      compare && second ? [catalog.selected, second] : [catalog.selected];
    const completed = [];
    setRuns([]);
    setAgreement(null);
    setError("");
    try {
      for (const model of models) {
        setProgress("Running " + model.name + "…");
        const form = new FormData();
        form.append("file", file);
        form.append("model_id", model.id);
        if (projectId) form.append("project_id", projectId);
        const result = await api("/predict", { method: "POST", body: form });
        completed.push({
          id: result.id,
          filename: file.name,
          timestamp: new Date().toISOString(),
          result,
          original: preview,
          project: projects.data?.find((p) => p.id === projectId)?.title,
        });
        setRuns([...completed]);
      }
      if (completed.length === 2) {
        setProgress("Comparing masks…");
        setAgreement(
          await maskAgreement(completed[0].result, completed[1].result),
        );
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setProgress("");
    }
  }

  async function sendFeedback(event) {
    event.preventDefault();
    setSending(true);
    setNotice("Sending…");
    try {
      const url =
        process.env.NEXT_PUBLIC_FEEDBACK_URL || "http://localhost:4000";
      const response = await fetch(url + "/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + sessionStorage.getItem("token"),
        },
        body: JSON.stringify({ message: feedback }),
      });
      if (!response.ok) throw new Error("Feedback could not be saved.");
      setNotice("Feedback saved.");
      setFeedback("");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <header className="workspace-header">
        <div>
          <h1>Analysis workspace</h1>
          <p>
            Segment a scene or compare how two models label the same pixels.
          </p>
        </div>
        <Link className="button secondary" href="/history">
          Open history <span aria-hidden="true">↗</span>
        </Link>
      </header>
      <form className="analysis-form" onSubmit={predict}>
        <section className="card upload-card">
          <h2>Source image</h2>
          <label
            className={dragging ? "drop-zone dragging" : "drop-zone"}
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!busy) chooseFile(event.dataTransfer.files[0]);
            }}
          >
            <input
              className="visually-hidden"
              type="file"
              aria-label="Choose satellite image"
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={(event) => {
                chooseFile(event.target.files[0]);
                event.target.value = "";
              }}
            />
            {preview ? (
              <img src={preview} alt="" className="upload-thumbnail" />
            ) : (
              <span className="upload-symbol" aria-hidden="true">
                ↑
              </span>
            )}
            <strong>{file ? file.name : "Drop an image or browse"}</strong>
            <small>
              {file
                ? (file.size / 1048576).toFixed(2) + " MB · Browse to replace"
                : "JPEG or PNG · up to 20 MB"}
            </small>
          </label>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={loadSample}
          >
            Try the sample scene
          </button>
        </section>
        <section className="card run-card">
          <h2>Run settings</h2>
          <ModelSelect catalog={catalog} disabled={busy} />
          {alternatives.length > 0 && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={compare}
                disabled={busy}
                onChange={(event) => setCompare(event.target.checked)}
              />
              Compare with another model
            </label>
          )}
          {compare && second && (
            <label>
              Comparison model
              <select
                value={second.id}
                disabled={busy}
                onChange={(event) => setSecondId(event.target.value)}
              >
                {alternatives.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Save to project
            <select
              value={projectId}
              disabled={busy || projects.loading}
              onChange={(event) => setProjectId(event.target.value)}
            >
              <option value="">No project</option>
              {projects.data?.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
          </label>
          {projects.error && <ErrorMessage error={projects.error} />}
          <button type="submit" disabled={busy || !file || !catalog.selected}>
            {compare && second ? "Compare models" : "Analyze image"}
          </button>
          <p role="status" className="run-status">
            {progress}
          </p>
          <ErrorMessage error={error} />
        </section>
      </form>
      {runs.length > 0 && (
        <>
          <header className="section-heading results-header">
            <div>
              <h2>Analysis results</h2>
              <p className="muted">{file.name}</p>
            </div>
            <button
              type="button"
              className="secondary"
              onClick={() => exportReport(runs)}
            >
              Export CSV
            </button>
          </header>
          <div className="grid result-grid">
            {runs.map((run) => (
              <AnalysisViewer
                key={run.id}
                original={preview}
                result={run.result}
              />
            ))}
          </div>
          <ClassBreakdown
            key={runs[0].id}
            runs={runs}
            agreement={agreement}
            project={runs[0].project}
          />
        </>
      )}
      <details className="card feedback-panel">
        <summary>Send feedback</summary>
        <form onSubmit={sendFeedback}>
          <label>
            Message
            <textarea
              required
              maxLength={1000}
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
            />
          </label>
          <button disabled={sending}>Send feedback</button>
        </form>
        <p role="status">{notice}</p>
      </details>
    </>
  );
}
