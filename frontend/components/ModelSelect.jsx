"use client";

import { useState } from "react";
import { useFetch } from "../hooks/useFetch";
import { ErrorMessage } from "./UI";

export function useModels(path = "/public/model-versions") {
  const query = useFetch(path);
  const [selectedId, select] = useState("");
  const models = query.data ?? [];
  const selected =
    models.find((model) => model.id === selectedId) ??
    models.find((model) => model.id === "default") ??
    models[0];
  return { ...query, models, selected, select };
}

export function ModelSelect({
  catalog,
  disabled = false,
  onChange = catalog.select,
}) {
  if (catalog.loading) return <p role="status">Loading models…</p>;
  if (catalog.error) return <ErrorMessage error={catalog.error} />;
  if (!catalog.selected) return <p className="muted">No models are ready.</p>;

  return (
    <label>
      Segmentation model
      <select
        value={catalog.selected.id}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        {catalog.models.map((model) => (
          <option key={model.id} value={model.id}>
            {model.name}
            {model.ready === false ? " (unavailable)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
