"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, classes, colors } from "../../../lib/api";
import { modelLabel, percent } from "../../../lib/analysis";
import { ErrorMessage, Loader } from "../../../components/UI";

async function allRows(route, signal) {
  const rows = [];
  for (let page = 1; ; page++) {
    const batch = await api(route + "?limit=100&page=" + page, { signal });
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}
const dateOf = (row) =>
  new Date(
    /(?:Z|[+-]\d\d:\d\d)$/.test(row.timestamp)
      ? row.timestamp
      : row.timestamp + "Z",
  );

export default function Overview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [project, setProject] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setData(null);
    Promise.all([
      allRows("/projects", signal),
      allRows("/history", signal),
      api("/public/model-versions", { signal }),
    ])
      .then(([projects, history, models]) => {
        if (!signal.aborted) setData({ projects, history, models });
      })
      .catch((e) => {
        if (!signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [revision]);
  const runs =
    data?.history.filter((r) => !project || r.project_id === project) || [];
  const mean = (fn) =>
    runs.reduce((sum, r) => sum + fn(r.output), 0) / runs.length;
  const activity = Array.from({ length: 7 }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() + i - 6);
    return {
      day: day.toLocaleDateString("en-US", { weekday: "short" }),
      runs: runs.filter((r) => dateOf(r).toDateString() === day.toDateString())
        .length,
    };
  });
  return (
    <>
      <header className="workspace-header">
        <div>
          <h1>Study overview</h1>
          <p>Explore your saved predictions and activity over the past week.</p>
        </div>
        <div className="actions">
          <button
            className="secondary"
            disabled={!data && !error}
            onClick={() => {
              setProject("");
              setRevision(revision + 1);
            }}
          >
            Refresh
          </button>
          <Link href="/dashboard" className="button">
            New analysis
          </Link>
        </div>
      </header>
      <ErrorMessage error={error} />
      {!data && !error && <Loader />}
      {data && (
        <>
          <label>
            Filter runs by project
            <select
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option value="">All projects and unassigned runs</option>
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          <div className="metric-summary">
            <div>
              Saved runs<strong>{runs.length}</strong>
            </div>
            <div>
              All projects<strong>{data.projects.length}</strong>
            </div>
            <div>
              Models online<strong>{data.models.length}</strong>
            </div>
            <div>
              Mean confidence
              <strong>
                {runs.length ? percent(mean((r) => r.confidence)) : "—"}
              </strong>
            </div>
          </div>
          {runs.length ? (
            <>
              <div className="grid">
                <section className="card">
                  <h2>Analysis activity</h2>
                  <p className="muted">Runs per day · including today</p>
                  <ResponsiveContainer width="100%" height={232}>
                    <BarChart data={activity}>
                      <XAxis
                        dataKey="day"
                        tick={{ fill: "#b2bdb2", fontSize: 11 }}
                      />
                      <YAxis
                        width={30}
                        allowDecimals={false}
                        tick={{ fill: "#b2bdb2" }}
                      />
                      <Tooltip
                        contentStyle={{ backgroundColor: "#181f1b" }}
                        cursor={{ fill: "#2b392b" }}
                      />
                      <Bar
                        dataKey="runs"
                        isAnimationActive={false}
                        radius={[6, 6, 0, 0]}
                        fill="#d8ed9b"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </section>
                <section className="card">
                  <h2>Mean predicted coverage</h2>
                  <p className="muted">
                    Each run counts equally, regardless of its ground area.
                  </p>
                  {classes.map((c, i) => {
                    const share = mean((r) => r.distribution[i]);
                    return (
                      <div
                        key={c}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "90px 1fr 55px",
                          alignItems: "center",
                          gap: 10,
                          marginBottom: 12,
                        }}
                      >
                        {c}
                        <span
                          className="share-track"
                          style={{ display: "block", width: "100%", height: 9 }}
                        >
                          <span
                            style={{
                              background: colors[i],
                              width: percent(share),
                            }}
                          />
                        </span>
                        {percent(share)}
                      </div>
                    );
                  })}
                </section>
              </div>
              <section className="card">
                <div className="section-heading">
                  <h2>Recent analyses</h2>
                  <Link
                    href={"/history" + (project ? "?project=" + project : "")}
                  >
                    All runs
                  </Link>
                </div>
                <div className="table-scroll">
                  <table className="history-table">
                    <thead>
                      <tr>
                        <th>Image</th>
                        <th>Analyzed</th>
                        <th>Model</th>
                        <th>Confidence</th>
                        <th>Report</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.slice(0, 5).map((r) => (
                        <tr key={r.id}>
                          <th>{r.input.filename}</th>
                          <td>{dateOf(r).toLocaleString()}</td>
                          <td>{modelLabel(r.output)}</td>
                          <td>{percent(r.output.confidence)}</td>
                          <td>
                            <Link
                              href={
                                "/history?run=" +
                                r.id +
                                "&page=" +
                                (1 + Math.floor(data.history.indexOf(r) / 12))
                              }
                            >
                              Inspect
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="card">
              <h2>No analyses yet</h2>
              <p>
                Upload an image or use the sample to generate your first
                land-cover chart.
              </p>
              <Link href="/dashboard">Start an analysis</Link>
            </section>
          )}
          <div className="actions">
            <Link className="button secondary" href="/map">
              Measure land
            </Link>
            <Link className="button secondary" href="/change">
              Compare dates
            </Link>
            <Link className="button secondary" href="/projects">
              Manage projects
            </Link>
          </div>
        </>
      )}
    </>
  );
}
