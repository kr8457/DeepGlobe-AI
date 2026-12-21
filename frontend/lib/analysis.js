import { classes } from "./api";

export const sampleImage = "/river-valley.jpg";
export const maskImage = (result) =>
  "data:image/png;base64," + result.mask_base64;
export const modelLabel = (result) =>
  result.model_name || result.model_version || "Model";
export const percent = (fraction) => (100 * fraction).toFixed(1) + "%";

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvCell(value) {
  if (typeof value === "number") return String(value);
  const text = String(value ?? "");
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function exportReport(runs, hectares = null) {
  const headers = [
    "Filename",
    "Date",
    "Prediction ID",
    "Model",
    "Checkpoint",
    "Land-cover class",
    "Share (%)",
    "Mean confidence (%)",
    "Inference (ms)",
  ];
  if (hectares !== null)
    headers.push("Scene area (ha)", "Estimated class area (ha)");
  const rows = runs.flatMap(({ id, filename, timestamp, result }) =>
    classes.map((name, index) => [
      filename,
      timestamp,
      id,
      modelLabel(result),
      result.model_version,
      name,
      Number((100 * result.distribution[index]).toFixed(3)),
      Number((100 * result.confidence).toFixed(3)),
      Number(result.inference_ms.toFixed(2)),
      ...(hectares === null
        ? []
        : [
            hectares,
            Number((hectares * result.distribution[index]).toFixed(6)),
          ]),
    ]),
  );
  const csv = [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  downloadBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
    hectares === null ? "deepglobe-analysis.csv" : "deepglobe-area.csv",
  );
}

async function decodeImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export async function compareMasks(first, second, highlight = false) {
  const images = await Promise.all(
    [first, second].map((result) => decodeImage(maskImage(result))),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(...images.map((image) => image.naturalWidth));
  canvas.height = Math.min(...images.map((image) => image.naturalHeight));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingEnabled = false;
  const [left, right] = images.map((image) => {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  });
  const changes = highlight
    ? context.createImageData(canvas.width, canvas.height)
    : null;
  let matching = 0;
  for (let pixel = 0; pixel < left.length; pixel += 4) {
    const same =
      left[pixel] === right[pixel] &&
      left[pixel + 1] === right[pixel + 1] &&
      left[pixel + 2] === right[pixel + 2];
    if (same) matching++;
    if (changes)
      changes.data.set(same ? [28, 45, 39, 255] : [255, 100, 145, 255], pixel);
  }
  const agreement = matching / (canvas.width * canvas.height);
  if (!changes) return { agreement };
  context.putImageData(changes, 0, 0);
  return { agreement, share: 1 - agreement, src: canvas.toDataURL() };
}

export async function maskAgreement(first, second) {
  return (await compareMasks(first, second)).agreement;
}
