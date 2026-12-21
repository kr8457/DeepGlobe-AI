"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  boundary,
  coordinates,
  measure,
  units,
} from "../../../lib/geometry.mjs";
import { downloadBlob } from "../../../lib/analysis";
import { ErrorMessage } from "../../../components/UI";
import { useFetch } from "../../../hooks/useFetch";

const StreetMap = dynamic(() => import("../../../components/StreetMap"), {
  ssr: false,
  loading: () => <p>Loading map…</p>,
});
let cities;

export default function MapPage() {
  const [points, setPoints] = useState([]);
  const [target, setTarget] = useState(null);
  const [fit, setFit] = useState(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState([]);
  const [pending, setPending] = useState(false);
  const [entry, setEntry] = useState("");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [project, setProject] = useState("");
  const [saved, setSaved] = useState(false);
  const projects = useFetch("/projects?limit=100");
  useEffect(() => {
    const value = JSON.parse(sessionStorage.getItem("study") || "null");
    if (value) {
      setPoints(value.points);
      setFit(value.points);
      setName(value.name);
      setProject(value.project);
      setSaved(true);
    }
  }, []);
  let shape, warning;
  try {
    shape = boundary(points);
  } catch (e) {
    warning = e.message;
  }
  function update(next) {
    if (next.length > 300) return setError("Maximum 300 corners.");
    setPoints(next);
    setSaved(false);
    setError("");
  }
  function add({ lat, lng }) {
    if (Math.abs(lat) > 85) return setError("Use latitudes from -85 to 85.");
    update([...points, [lat, lng]]);
  }
  function move(i, { lat, lng }) {
    update(
      points.map((point, k) =>
        i === k ? [Math.max(-85, Math.min(85, lat)), lng] : point,
      ),
    );
  }
  function addCoordinates(e) {
    e.preventDefault();
    try {
      const next = [...points, coordinates(entry)];
      update(next);
      setFit(next);
      setEntry("");
    } catch (e) {
      setError(e.message);
    }
  }
  async function search(e) {
    e.preventDefault();
    setHits([]);
    setError("");
    const q = query.trim().toLowerCase();
    if (/^[-+\d.]/.test(q)) {
      try {
        setTarget(coordinates(q));
      } catch (e) {
        setError(e.message);
      }
      return;
    }
    if (q.length < 2) return setError("Enter at least two letters.");
    setPending(true);
    try {
      cities ??= await (await fetch("/cities.json")).json();
      const found = cities
        .filter(([city]) => city.toLowerCase().startsWith(q))
        .slice(0, 8);
      if (!found.length)
        setError("No matching city. Try a larger nearby city or coordinates.");
      setHits(found);
    } catch {
      setError("City index unavailable. Enter coordinates instead.");
    } finally {
      setPending(false);
    }
  }
  function save() {
    sessionStorage.setItem(
      "study",
      JSON.stringify({ points, name, project, hectares: shape.hectares }),
    );
    setSaved(true);
  }
  return (
    <>
      <header className="workspace-header">
        <div>
          <h1>Measure a study area</h1>
          <p>
            Click around a parcel in order. Drag numbered corners to refine it.
            Three corners close the boundary.
          </p>
        </div>
      </header>
      <div className="boundary-grid">
        <section className="card">
          <form className="inline-form form-wide" onSubmit={search}>
            <input
              type="search"
              aria-label="Find a city or coordinates"
              placeholder="City or latitude, longitude"
              required
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button disabled={pending}>{pending ? "Finding…" : "Find"}</button>
          </form>
          <small>
            City index from <a href="https://www.geonames.org/">GeoNames</a> ·{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
          </small>
          <ul className="search-list">
            {hits.map(([city, lat, lon], i) => (
              <li key={i}>
                <button
                  className="secondary compact"
                  onClick={() => {
                    setTarget([lat, lon]);
                    setHits([]);
                    setQuery(city);
                  }}
                >
                  {city} · {lat}, {lon}
                </button>
              </li>
            ))}
          </ul>
          <StreetMap {...{ points, add, move, target, fit }} />
          <div className="actions">
            <button
              className="secondary"
              disabled={!points.length}
              onClick={() => update(points.slice(0, -1))}
            >
              Undo corner
            </button>
            <button
              className="secondary"
              disabled={!points.length}
              onClick={() => setFit([...points])}
            >
              Fit boundary
            </button>
            <button
              className="secondary"
              disabled={!points.length}
              onClick={() => {
                update([]);
                sessionStorage.removeItem("study");
              }}
            >
              Clear
            </button>
          </div>
          <p className="muted">
            Street tiles require internet. This map measures the boundary.
            Upload matching satellite imagery separately.
          </p>
        </section>
        <section className="card">
          <h2>{points.length} corners</h2>
          <form onSubmit={addCoordinates} className="inline-form">
            <input
              placeholder="33.69, 73.04"
              aria-label="Corner latitude, longitude"
              value={entry}
              onChange={(e) => setEntry(e.target.value)}
              required
            />
            <button>Add</button>
          </form>
          <ErrorMessage error={warning || error} />
          <p className="muted">Enter decimal latitude, then longitude.</p>
          {points.length > 0 && (
            <details>
              <summary>Corner coordinates</summary>
              <ol>
                {points.map(([a, b], i) => (
                  <li key={i}>
                    {a.toFixed(6)}, {b.toFixed(6)}
                  </li>
                ))}
              </ol>
            </details>
          )}
          {shape && (
            <div className="observations">
              {Object.keys(units).map((u) => (
                <strong className="area-readout" key={u}>
                  {measure(shape.hectares, u)}
                </strong>
              ))}
            </div>
          )}
          <label>
            Study location
            <input
              placeholder="e.g. North field"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
            />
          </label>
          <label>
            Project for analysis
            <select
              value={project}
              onChange={(e) => {
                setProject(e.target.value);
                setSaved(false);
              }}
            >
              <option value="">No project</option>
              {projects.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          <ErrorMessage error={projects.error} />
          <div className="actions">
            <button disabled={!shape} onClick={save}>
              Use area in this tab
            </button>
            <button
              disabled={!shape}
              className="secondary"
              onClick={() =>
                downloadBlob(
                  new Blob(
                    [
                      JSON.stringify({
                        type: "Feature",
                        geometry: shape.geometry,
                        properties: { name, hectares: shape.hectares },
                      }),
                    ],
                    { type: "application/geo+json" },
                  ),
                  "boundary.geojson",
                )
              }
            >
              GeoJSON
            </button>
          </div>
          {saved && shape && (
            <>
              <p role="status">
                Boundary saved in this tab. Only apply it to imagery covering
                the same area.
              </p>
              <div className="actions">
                <Link href="/dashboard?study=1" className="button">
                  Analyze image
                </Link>
                <Link href="/change?study=1">Compare dates</Link>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
