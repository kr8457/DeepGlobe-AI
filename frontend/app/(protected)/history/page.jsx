"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AnalysisViewer,
  ClassBreakdown,
} from "../../../components/AnalysisViewer";
import { ErrorMessage, State } from "../../../components/UI";
import { useModels } from "../../../components/ModelSelect";
import { useFetch } from "../../../hooks/useFetch";
import { apiBlob } from "../../../lib/api";
import { exportReport, modelLabel, percent } from "../../../lib/analysis";

const pageSize = 12;
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const utcTimestamp = (timestamp) =>
  /(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp) ? timestamp : timestamp + "Z";
const asReport = (row) => ({
  id: row.id,
  filename: row.input.filename,
  timestamp: utcTimestamp(row.timestamp),
  result: row.output,
});

function SavedPreview({ run, project }) {
  const [images, setImages] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const kinds = ["original", "mask", "overlay"];
    const urls = [];
    Promise.all(
      kinds.map((kind) =>
        apiBlob("/history/" + run.id + "/assets/" + kind, {
          signal: controller.signal,
        }),
      ),
    )
      .then((blobs) => {
        if (controller.signal.aborted) return;
        urls.push(...blobs.map((blob) => URL.createObjectURL(blob)));
        setImages(
          Object.fromEntries(kinds.map((kind, index) => [kind, urls[index]])),
        );
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [run.id]);

  if (error) return <ErrorMessage error={error} />;
  if (!images) return <p role="status">Loading saved images…</p>;
  return (
    <div className="grid saved-preview">
      <AnalysisViewer
        original={images.original}
        mask={images.mask}
        overlay={images.overlay}
        result={run.output}
      />
      <ClassBreakdown
        runs={[{ ...asReport(run), ...images }]}
        project={project}
      />
    </div>
  );
}

function HistoryResults({ path, projects, page, setPage, initialRun }) {
  const query = useFetch(path);
  const [expanded, setExpanded] = useState(initialRun);
  const rows = query.data ?? [];
  const selected = rows.find((row) => row.id === expanded);
  const projectNames = new Map(
    projects.map((project) => [project.id, project.title]),
  );

  return (
    <>
      <section className="card history-list">
        <div className="section-heading">
          <h2>Saved runs</h2>
          <button
            className="secondary"
            disabled={!rows.length}
            onClick={() => exportReport(rows.map(asReport))}
          >
            Export page CSV
          </button>
        </div>
        <State query={query}>
          <div className="table-scroll">
            <table className="history-table">
              <thead>
                <tr>
                  <th scope="col">Image</th>
                  <th scope="col">Model</th>
                  <th scope="col">Project</th>
                  <th scope="col">Confidence</th>
                  <th scope="col">Analyzed</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((run) => (
                  <tr key={run.id}>
                    <th scope="row">{run.input.filename}</th>
                    <td>{modelLabel(run.output)}</td>
                    <td>
                      {run.project_id
                        ? projectNames.get(run.project_id) ||
                          "Unavailable project"
                        : "—"}
                    </td>
                    <td>{percent(run.output.confidence)}</td>
                    <td>
                      <time dateTime={utcTimestamp(run.timestamp)}>
                        {dateFormatter.format(
                          new Date(utcTimestamp(run.timestamp)),
                        )}
                      </time>
                    </td>
                    <td>
                      <button
                        className="secondary compact"
                        aria-expanded={run.id === expanded}
                        onClick={() =>
                          setExpanded(run.id === expanded ? null : run.id)
                        }
                      >
                        {run.id === expanded ? "Close" : "Inspect"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </State>
        <div className="pagination">
          <button
            className="secondary compact"
            disabled={page === 1 || query.loading}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            className="secondary compact"
            disabled={rows.length < pageSize || query.loading}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      </section>
      {selected && (
        <section>
          <header className="section-heading results-header">
            <h2>{selected.input.filename}</h2>
            <button
              className="secondary"
              onClick={() => exportReport([asReport(selected)])}
            >
              Export run CSV
            </button>
          </header>
          <SavedPreview
            key={selected.id}
            run={selected}
            project={projectNames.get(selected.project_id)}
          />
        </section>
      )}
    </>
  );
}

export default function History() {
  const catalog = useModels();
  const projects = useFetch("/projects?limit=100");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({
    q: "",
    model_id: "",
    project_id: "",
  });
  const [page, setPage] = useState(1);
  const [initialRun, setInitialRun] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get("project");
    if (/^[a-f0-9]{24}$/.test(params.get("run") || "")) {
      setInitialRun(params.get("run"));
      if (/^[1-9]\d{0,3}$/.test(params.get("page")))
        setPage(Number(params.get("page")));
    }
    if (/^[a-f0-9]{24}$/.test(projectId ?? ""))
      setFilters((current) => ({ ...current, project_id: projectId }));
  }, []);

  function applyFilter(name, value) {
    setPage(1);
    setFilters((current) => ({ ...current, [name]: value }));
  }

  const params = new URLSearchParams({ page, limit: pageSize });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const path = "/history?" + params.toString();

  return (
    <>
      <header className="workspace-header">
        <div>
          <h1>Prediction history</h1>
          <p>
            Find past runs, reopen their imagery, and export land-cover
            summaries.
          </p>
        </div>
        <Link className="button" href="/dashboard">
          New analysis
        </Link>
      </header>
      <form
        className="card history-filters"
        onSubmit={(event) => {
          event.preventDefault();
          applyFilter("q", search.trim());
        }}
      >
        <label>
          Filename
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={255}
            placeholder="Search by filename"
          />
        </label>
        <label>
          Model
          <select
            value={filters.model_id}
            onChange={(event) => applyFilter("model_id", event.target.value)}
          >
            <option value="">All models</option>
            {catalog.models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Project
          <select
            value={filters.project_id}
            onChange={(event) => applyFilter("project_id", event.target.value)}
          >
            <option value="">All projects</option>
            {projects.data?.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="secondary">
          Search
        </button>
      </form>
      <HistoryResults
        key={path + initialRun}
        path={path}
        projects={projects.data ?? []}
        page={page}
        setPage={setPage}
        initialRun={initialRun}
      />
    </>
  );
}
