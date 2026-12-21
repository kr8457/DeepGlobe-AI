"use client";

import {
  Bar,
  BarChart,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useEffect, useState } from "react";
import { ChartCard } from "../../../components/UI";
import { ModelSelect, useModels } from "../../../components/ModelSelect";
import { api, classes } from "../../../lib/api";
import { csvCell, downloadBlob } from "../../../lib/analysis";

const palette = [
  "#66e0ff",
  "#f4d35e",
  "#ed89c8",
  "#81c784",
  "#929eff",
  "#eee",
  "#aaa",
];
const percent = (value) => (value * 100).toFixed(2) + "%";
const tick = { fill: "#b2bdb2", fontSize: 12 };

const columns = [
  ["mean_iou", "Mean IoU"],
  ["accuracy", "Accuracy"],
  ["precision", "Precision"],
  ["recall", "Recall"],
  ["f1", "F1"],
];

function exportComparison(rows) {
  const header = [
    "Model",
    "Checkpoint",
    ...columns.map(([, label]) => label + " (%)"),
    "Median inference (ms)",
    "Device",
    "Timed patches",
    "Input size",
    "Test images",
    "Test patches",
    "Pixels",
    "Test SHA256",
    "Independent test confirmed",
    "Evaluated UTC",
  ];
  const data = rows.map(({ name, report: m }) => [
    name,
    m.model_version,
    ...columns.map(([key]) => 100 * m[key]),
    m.inference_ms,
    m.device,
    m.timed_patches,
    m.input_size,
    m.test_sources,
    m.test_patches,
    m.pixels,
    m.test_digest,
    !!m.independent_test_confirmed,
    m.timestamp,
  ]);
  const csv = [header, ...data]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  downloadBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
    "deepglobe-comparison.csv",
  );
}

export default function Metrics() {
  const catalog = useModels();
  const [results, setResults] = useState(null);
  const [sort, setSort] = useState("mean_iou");
  useEffect(() => {
    if (!catalog.data) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all(
      catalog.data.map(async (model) => {
        try {
          const report = await api(
            "/metrics?model_id=" + encodeURIComponent(model.id),
            { signal },
          );
          if (report && report.model_version !== model.version)
            throw new Error("Model changed. Refresh to reload.");
          return { ...model, report };
        } catch (error) {
          return { ...model, error: error.message };
        }
      }),
    ).then((rows) => {
      if (!signal.aborted) setResults({ catalog: catalog.data, rows });
    });
    return () => controller.abort();
  }, [catalog.data]);

  const loading =
    catalog.loading || (!!catalog.data && results?.catalog !== catalog.data);
  const rows = loading || catalog.error ? [] : (results?.rows ?? []);
  const ready = rows.filter((row) => row.report);
  const current = rows.find((row) => row.id === catalog.selected?.id);
  const m = current?.report;
  const sample = ready[0]?.report;
  const matched =
    sample?.test_digest &&
    ready.every(
      ({ report }) =>
        report.test_digest === sample.test_digest &&
        report.pixels === sample.pixels,
    );
  const comparable = matched && ready.length > 1;
  const best = comparable
    ? Math.max(...ready.map((row) => row.report.mean_iou))
    : null;
  const timed =
    comparable &&
    ready.every(
      ({ report }) =>
        report.device === sample.device && Number.isFinite(report.inference_ms),
    );
  const fastest = timed
    ? Math.min(...ready.map((row) => row.report.inference_ms))
    : null;
  const order = sort === "inference_ms" && !timed ? "mean_iou" : sort;
  if (comparable)
    ready.sort(
      (a, b) =>
        (order === "inference_ms" ? 1 : -1) *
        (a.report[order] - b.report[order]),
    );

  return (
    <>
      <h1>Model performance</h1>
      <div className="actions">
        <button disabled={loading} onClick={catalog.refresh}>
          Refresh
        </button>
        {!!ready.length && (
          <button className="secondary" onClick={() => exportComparison(ready)}>
            Download comparison CSV
          </button>
        )}
      </div>
      {loading && <p role="status">Loading evaluations…</p>}
      {!!ready.length && (
        <ChartCard title="Model comparison">
          <p>
            {ready.length} of {rows.length} models evaluated{" "}
            {matched && (
              <>
                · {sample.test_sources} images · {sample.test_patches} patches ·{" "}
                {sample.pixels.toLocaleString()} pixels per model
              </>
            )}
          </p>
          {ready.length > 1 && !matched && (
            <p className="metric-warning">
              The test data could differ. Run all models on the same patches to
              enable ranking.
            </p>
          )}
          {ready.some((row) => !row.report.independent_test_confirmed) && (
            <p className="metric-warning">
              Training overlap is unknown. Scores may overestimate performance
              on new imagery.
            </p>
          )}
          {comparable && (
            <label>
              Rank by
              <select
                value={order}
                onChange={(event) => setSort(event.target.value)}
              >
                {columns.map(([key, title]) => (
                  <option key={key} value={key}>
                    {title}
                  </option>
                ))}
                {timed && <option value="inference_ms">Inference time</option>}
              </select>
            </label>
          )}
          <div className="table-scroll">
            <table className="distribution-table benchmarks">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  {columns.map(([key, title]) => (
                    <th key={key} scope="col">
                      {title}
                    </th>
                  ))}
                  <th scope="col">Median / patch</th>
                </tr>
              </thead>
              <tbody>
                {ready.map(({ id, name, report }) => (
                  <tr key={id}>
                    <th scope="row">
                      <a href="#details" onClick={() => catalog.select(id)}>
                        {name}
                      </a>
                      {report.mean_iou === best && <small>Best mean IoU</small>}
                    </th>
                    {columns.map(([key, title]) => (
                      <td key={key} data-label={title}>
                        {percent(report[key])}
                        {key === "mean_iou" && (
                          <span style={{ width: percent(report[key]) }} />
                        )}
                      </td>
                    ))}
                    <td data-label="Median / patch">
                      {Number.isFinite(report.inference_ms)
                        ? report.inference_ms.toFixed(1) + " ms"
                        : "—"}
                      {timed && report.inference_ms === fastest && (
                        <small>Fastest</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Mean IoU measures the average overlap across seven land-cover
            classes. Higher is better.
          </p>
          {timed && (
            <p className="muted">
              Median {sample.device.toUpperCase()} time over{" "}
              {sample.timed_patches} patches per model, excluding the first
              warm-up patch. Lower is faster.
            </p>
          )}
        </ChartCard>
      )}
      {rows
        .filter((row) => !row.report)
        .map((row) => (
          <p role="status" key={row.id}>
            {row.name} ·{" "}
            {row.error ||
              "No evaluation saved. An administrator can run Evaluate after preparing the dataset."}
          </p>
        ))}
      <h2 id="details">Model details</h2>
      <ModelSelect catalog={catalog} />
      {m && (
        <>
          <div className="actions">
            <button
              className="secondary"
              onClick={() =>
                downloadBlob(
                  new Blob(
                    [JSON.stringify({ ...m, model_id: current.id }, null, 2)],
                    { type: "application/json" },
                  ),
                  "metrics-" + m.model_version + ".json",
                )
              }
            >
              Download metrics
            </button>
          </div>
          <Report m={m} />
        </>
      )}
    </>
  );
}

function ScoreChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart
        data={data}
        margin={{ top: 15, right: 10, left: 0, bottom: 30 }}
      >
        <XAxis
          dataKey="name"
          tick={tick}
          interval={0}
          angle={-35}
          textAnchor="end"
          height={60}
        />
        <YAxis
          domain={[0, 1]}
          width={48}
          tick={tick}
          tickFormatter={(v) => Math.round(v * 100) + "%"}
        />
        <Tooltip
          formatter={percent}
          contentStyle={{ backgroundColor: "#181f1b" }}
        />
        <Bar
          dataKey="value"
          fill="#8ce5bf"
          radius={[5, 5, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Report({ m }) {
  const scores = [
    { name: "Accuracy", value: m.accuracy },
    { name: "Precision", value: m.precision },
    { name: "Recall", value: m.recall },
    { name: "F1", value: m.f1 },
  ];
  return (
    <>
      <p>
        Checkpoint {m.model_version} · {m.test_sources} test images ·{" "}
        {m.test_patches} patches · {new Date(m.timestamp).toLocaleString()}
      </p>
      <div className="metric-summary">
        {scores.map(({ name, value }) => (
          <div key={name}>
            {name}
            <strong>{percent(value)}</strong>
          </div>
        ))}
      </div>
      <div className="grid">
        <ChartCard title="Classification scores">
          <p className="muted">
            Pixel accuracy and macro averages across seven classes
          </p>
          <ScoreChart data={scores} />
        </ChartCard>
        <ChartCard title="One-vs-rest ROC">
          <p className="muted">
            False positive rate (x) and true positive rate (y) ·{" "}
            {m.roc_sample_pixels.toLocaleString()} sampled pixels
          </p>
          <ResponsiveContainer width="100%" height={350}>
            <ScatterChart margin={{ top: 10, right: 15, bottom: 5, left: 0 }}>
              <XAxis
                type="number"
                dataKey="fpr"
                name="False positive rate"
                domain={[0, 1]}
                tick={tick}
              />
              <YAxis
                type="number"
                dataKey="tpr"
                name="True positive rate"
                domain={[0, 1]}
                tick={tick}
                width={40}
              />
              <Tooltip contentStyle={{ backgroundColor: "#181f1b" }} />
              <Legend />
              {m.roc_curves.map((r) => (
                <Scatter
                  key={r.class_id}
                  name={
                    classes[r.class_id] +
                    " (" +
                    (r.auc?.toFixed(2) ?? "N/A") +
                    ")"
                  }
                  data={r.points}
                  line
                  shape={() => null}
                  fill={palette[r.class_id]}
                  isAnimationActive={false}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <ChartCard title="Confusion matrix">
        <p className="muted">
          Rows show actual classes. Columns show predictions for{" "}
          {m.pixels.toLocaleString()} pixels.
        </p>
        <div className="table-scroll">
          <table className="matrix">
            <thead>
              <tr>
                <th scope="col">Actual</th>
                {classes.map((c) => (
                  <th scope="col" key={c}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.confusion_matrix.map((row, i) => (
                <tr key={classes[i]}>
                  <th scope="row">{classes[i]}</th>
                  {row.map((v, j) => (
                    <td
                      key={classes[j]}
                      style={{
                        background:
                          "rgba(100,220,170," +
                          (0.05 + (0.35 * v) / Math.max(1, ...row)) +
                          ")",
                      }}
                    >
                      {v.toLocaleString()}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
      <ChartCard title="Per-class intersection over union">
        <p>Mean IoU {percent(m.mean_iou)}</p>
        <ScoreChart
          data={classes.map((name, i) => ({ name, value: m.iou[i] }))}
        />
      </ChartCard>
    </>
  );
}
