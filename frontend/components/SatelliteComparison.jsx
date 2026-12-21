"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import SceneSwipe from "./SceneSwipe";
import { api } from "../lib/api";
import { percent, downloadBlob } from "../lib/analysis";
import { measure } from "../lib/geometry.mjs";
import { ErrorMessage } from "./UI";

const fixed = (n) => n.toFixed(3);
const labels = ["Greener", "Less green", "Within threshold"];
const attribution =
  "Contains modified Copernicus Sentinel data. Source: Sentinel-2 L2A via Element 84 Earth Search.";

function rows(result) {
  return [
    result.gain,
    result.loss,
    result.pixels - result.gain - result.loss,
  ].map((n, i) => [
    labels[i],
    String(n),
    percent(n / result.pixels),
    (n / 100).toFixed(2),
  ]);
}
function csv(result) {
  const lines = [
    ["Acquisition", "Requested", "Actual", "Mean NDVI", "Scene ID"],
    ...result.scenes.map((s, i) => [
      i ? "After" : "Before",
      result.requested[i],
      s.date,
      fixed(s.mean),
      s.id,
    ]),
    ["Threshold", result.threshold],
    ["Compared pixels", result.pixels],
    ["Polygon pixels", result.total],
    ["Change", "Pixels", "Share", "Hectares"],
    ...rows(result),
    [attribution],
  ];
  downloadBlob(
    new Blob([lines.map((line) => line.join(",")).join("\r\n")], {
      type: "text/csv",
    }),
    "sentinel-change.csv",
  );
}

async function pdf(result) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const text = (s, x, y, size = 11) => doc.setFontSize(size).text(s, x, y);
  doc.setFillColor("#193e35").rect(0, 0, 596, 75, "F");
  doc.setTextColor("#d8ed9b");
  text("DEEPGLOBE   /   SENTINEL-2", 30, 25);
  doc.setTextColor("#ffffff");
  text("Vegetation change report", 30, 55, 21);
  doc.setTextColor("#193e35");
  const [lat, lon] = result.point;
  text(
    "Study boundary near " +
      lat.toFixed(5) +
      ", " +
      lon.toFixed(5) +
      "     |     10 m grid",
    30,
    102,
    13,
  );
  const sources = [...result.scenes.map((s) => s.image), result.mask];
  sources.forEach((src, i) => {
    const info = doc.getImageProperties(src);
    const ratio = Math.min(168 / info.width, 170 / info.height);
    doc.addImage(
      src,
      "PNG",
      30 + i * 182,
      120,
      info.width * ratio,
      info.height * ratio,
    );
    text(i === 2 ? "NDVI change" : result.scenes[i].date, 30 + i * 182, 309);
  });
  result.scenes.forEach((scene, i) => {
    text(
      "Requested " +
        result.requested[i] +
        "   /   Acquired " +
        scene.date +
        "   /   Mean NDVI " +
        fixed(scene.mean),
      30,
      345 + 43 * i,
    );
    text(scene.id, 30, 361 + 43 * i, 9);
  });
  text("Mean NDVI change  " + fixed(result.mean_change), 30, 450, 15);
  text(
    result.pixels +
      " of " +
      result.total +
      " polygon pixels compared. Gray areas are excluded.",
    30,
    474,
  );
  [["Change", "Pixels", "Share", "Hectares"], ...rows(result)].forEach(
    (row, i) => {
      doc
        .setFillColor(i % 2 ? "#ffffff" : "#e5efe8")
        .rect(30, 492 + i * 32, 530, 30, "F");
      row.forEach((s, j) => text(s, 42 + j * 132, 512 + i * 32));
    },
  );
  text(
    "Green: increase of at least 0.15. Orange: decrease of at least 0.15. Dark: smaller changes.",
    30,
    652,
  );
  text(
    "NDVI measures vegetation greenness. Season, weather and cloud-mask errors affect results.",
    30,
    677,
  );
  text(
    "Use matching seasons. This comparison cannot establish permanent land-cover change.",
    30,
    695,
  );
  text(attribution, 30, 799, 9);
  doc.save("sentinel-" + result.scenes.map((s) => s.date).join("-") + ".pdf");
}

export default function SatelliteComparison() {
  const [study, setStudy] = useState(null);
  const [dates, setDates] = useState(["", ""]);
  const [days, setDays] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  useEffect(
    () => setStudy(JSON.parse(sessionStorage.getItem("study") || "null")),
    [],
  );
  async function submit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    if (dates[0] >= dates[1])
      return setError("Choose an after date later than the before date.");
    setBusy(true);
    try {
      const data = await api("/compare/satellite", {
        method: "POST",
        body: JSON.stringify({
          before: dates[0],
          after: dates[1],
          window: days,
          points: study.points,
        }),
      });
      setResult({ ...data, requested: dates, point: study.points[0] });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="card">
        <h2>Sentinel-2 vegetation change</h2>
        <p>
          Compare vegetation greenness inside your boundary using red and
          near-infrared light. No image upload or satellite account required.
        </p>
        <div className="actions">
          <Link className="button secondary" href="/map">
            {study ? "Edit boundary" : "Draw a boundary"}
          </Link>
          {study && (
            <strong>
              {study.name || "Selected boundary"} ·{" "}
              {measure(study.hectares, "ha")}
            </strong>
          )}
        </div>
        {!study ? (
          <p>
            Draw a polygon on the map, choose “Use area in this tab”, then
            select “Compare dates”.
          </p>
        ) : (
          <form className="form-wide" onSubmit={submit}>
            <div className="grid">
              {dates.map((date, i) => (
                <label key={i}>
                  {i ? "After date" : "Before date"}
                  <input
                    type="date"
                    required
                    min="2017-01-01"
                    max={new Date().toISOString().slice(0, 10)}
                    value={date}
                    disabled={busy}
                    onChange={(e) => {
                      setDates(
                        dates.map((d, j) => (i === j ? e.target.value : d)),
                      );
                      setResult(null);
                    }}
                  />
                </label>
              ))}
              <label>
                Search around each date
                <select
                  value={days}
                  disabled={busy}
                  onChange={(e) => {
                    setDays(+e.target.value);
                    setResult(null);
                  }}
                >
                  {[0, 5, 10, 20, 30].map((d) => (
                    <option key={d} value={d}>
                      {d ? "± " + d + " days" : "Exact dates only"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="muted">
              Use the same season and an area up to 12 km across. The server
              sends the bounding box and dates to Earth Search and reads public
              satellite tiles. Only clear pixels shared by both scenes count.
            </p>
            <button disabled={busy}>
              {busy
                ? "Finding scenes and checking clouds…"
                : "Compare satellite images"}
            </button>
            <p role="status">
              {busy ? "This can take a minute. Keep the page open." : ""}
            </p>
          </form>
        )}
        <ErrorMessage error={error} />
      </section>
      {result && (
        <section className="satellite-result">
          <div className="section-heading">
            <h2>Mean NDVI change {fixed(result.mean_change)}</h2>
            <div className="actions">
              <button
                onClick={() =>
                  pdf(result).catch(() =>
                    setError("Could not create the PDF. Try CSV."),
                  )
                }
              >
                Download PDF
              </button>
              <button className="secondary" onClick={() => csv(result)}>
                Export CSV
              </button>
            </div>
          </div>
          <p>
            Compared {result.pixels.toLocaleString()} of{" "}
            {result.total.toLocaleString()} pixels (
            {percent(result.pixels / result.total)}) on a shared 10 m grid. Gray
            pixels were excluded.
          </p>
          <div className="grid">
            <div className="card">
              <h3>Actual capture dates</h3>
              <SceneSwipe
                before={result.scenes[0].image}
                after={result.scenes[1].image}
                left={result.scenes[0].date}
                right={result.scenes[1].date}
              />
              {result.scenes.map((s, i) => (
                <p key={s.id} className="break">
                  Requested {result.requested[i]} · Acquired {s.date} · NDVI{" "}
                  {fixed(s.mean)}
                  <br />
                  <small>{s.id}</small>
                </p>
              ))}
            </div>
            <div className="card">
              <div className="section-heading">
                <h3>Vegetation difference</h3>
                <a download="ndvi-change.png" href={result.mask}>
                  Save PNG
                </a>
              </div>
              <img
                className="change-map"
                src={result.mask}
                alt="Green shows higher NDVI, orange shows lower NDVI and dark teal shows smaller changes"
              />
              <p>
                Green means NDVI increased by at least {result.threshold}.
                Orange means it decreased by that much. Dark teal marks smaller
                changes.
              </p>
            </div>
          </div>
          <div className="card table-scroll">
            <table>
              <thead>
                <tr>
                  {["Change", "Pixels", "Share", "Hectares"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows(result).map((row) => (
                  <tr key={row[0]}>
                    {row.map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="metric-warning">
            NDVI is a vegetation index. Seasonal growth, rainfall and missed
            clouds can change it. These results alone cannot establish forest
            loss or development.
          </p>
          <p>
            {attribution} Download your report before leaving. Satellite results
            stay in this page and are separate from saved AI predictions.
          </p>
        </section>
      )}
    </>
  );
}
