import { classes, colors } from "./api";
import { maskImage, modelLabel, percent } from "./analysis";

export function observations(runs) {
  const notes = runs.map(({ result: r, date }) => {
    const top = Math.max(...r.distribution);
    const label = classes[r.distribution.indexOf(top)];
    return (
      (date || modelLabel(r)) +
      " predicts " +
      label.toLowerCase() +
      " for " +
      percent(top) +
      " of the scene. Mean confidence is " +
      percent(r.confidence) +
      "." +
      (r.confidence < 0.7
        ? " Review this result closely because mean confidence is below 70%."
        : "")
    );
  });
  if (runs.length === 2) {
    const delta = runs[1].result.distribution.map(
      (v, i) => v - runs[0].result.distribution[i],
    );
    const high = Math.max(...delta),
      low = Math.min(...delta);
    const subject = runs[0].date ? "The later image" : "The second model";
    notes.push(
      high < 0.0005 && low > -0.0005
        ? "All predicted shares differ by less than 0.05 percentage points."
        : subject +
            " shows " +
            (high * 100).toFixed(1) +
            " percentage points more " +
            classes[delta.indexOf(high)].toLowerCase() +
            " and " +
            (-low * 100).toFixed(1) +
            " points less " +
            classes[delta.indexOf(low)].toLowerCase() +
            ".",
    );
  }
  return notes;
}

async function picture(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 1000 / Math.max(img.width, img.height));
  canvas.width = Math.max(1, Math.round(img.width * ratio));
  canvas.height = Math.max(1, Math.round(img.height * ratio));
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return {
    data: canvas.toDataURL("image/jpeg", 0.93),
    aspect: img.width / img.height,
  };
}

export async function createReport({
  runs,
  hectares,
  project,
  location,
  notes,
  change,
}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const green = "#193e35",
    gray = "#455d56";
  function text(s, x, y, size = 11, bold = false, color = green) {
    doc
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size)
      .setTextColor(color);
    let line = String(s).replace(/[\r\n\t]/g, " ");
    while (line.length && doc.getTextWidth(line) > 558 - x)
      line = line.slice(0, -1);
    doc.text(line, x, y);
  }
  function header(title) {
    doc.setFillColor(green).rect(0, 0, 596, 80, "F");
    text("DEEPGLOBE    /    LAND ANALYSIS", 36, 29, 10, true, "#d8ed9b");
    text(title, 36, 59, 20, true, "#ffffff");
    text(
      "Generated " + new Date().toISOString().slice(0, 10),
      420,
      29,
      10,
      false,
      "#ffffff",
    );
    text("Project  /  " + (project || "Unassigned"), 36, 103, 11, true);
    text("Location  /  " + (location || "Unspecified"), 36, 120);
    text(
      "Predicted classes are estimates. Confidence does not measure accuracy.",
      36,
      789,
      10,
      true,
    );
    text(
      "Check image alignment and ground conditions before acting on these results.",
      36,
      805,
      10,
      false,
      gray,
    );
    text(String(doc.getNumberOfPages()), 540, 805, 10);
  }
  function paragraph(value, y) {
    doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(gray);
    const lines = doc.splitTextToSize(value, 515);
    doc.text(lines, 36, y, { lineHeightFactor: 1.3 });
    return y + lines.length * 15 + 7;
  }
  if (change) {
    header("Land-cover change");
    text(runs[0].date + "   /   " + runs[1].date, 36, 150, 14, true);
    const img = await picture(change.src);
    const width = Math.min(520, 208 * change.aspect);
    doc.addImage(img.data, "JPEG", 36, 166, width, width / change.aspect);
    text(
      "Pink marks changed predictions on " +
        percent(change.share) +
        " of the aligned grid.",
      36,
      394,
      12,
      true,
    );
    text("Class", 36, 428, 11, true);
    text("Before", 200, 428, 11, true);
    text("After", 315, 428, 11, true);
    text("Difference", 425, 428, 11, true);
    classes.forEach((label, i) => {
      const [a, b] = runs.map((r) => r.result.distribution[i]),
        y = 452 + 23 * i;
      text(label, 36, y);
      text(percent(a), 200, y);
      text(percent(b), 315, y);
      text(((b - a) * 100).toFixed(1) + " pp", 425, y);
    });
    paragraph(notes.at(-1), 634);
    paragraph(
      "Differences can reflect season, lighting, alignment or model error. Both images use the same checkpoint. The user supplied the capture dates and confirmed alignment.",
      696,
    );
    doc.addPage();
  }
  for (const [index, run] of runs.entries()) {
    if (index) doc.addPage();
    const r = run.result;
    header(run.date ? "Scene captured " + run.date : "Land-cover report");
    text(run.filename, 36, 146, 13, true);
    text(
      modelLabel(r) +
        "   /   " +
        r.model_version +
        "   /   Analyzed " +
        run.timestamp.slice(0, 10),
      36,
      165,
    );
    const sources = [
      run.original,
      run.mask || maskImage(r),
      run.overlay || "data:image/png;base64," + r.overlay_base64,
    ];
    const original = await picture(sources[0]);
    for (const [i, src] of sources.entries()) {
      const image = i === 0 ? original : await picture(src);
      const w = Math.min(165, 145 * original.aspect),
        h = w / original.aspect;
      const x = 36 + 176 * i;
      doc.addImage(image.data, "JPEG", x, 187 + (145 - h) / 2, w, h);
      text(["Original", "Mask", "Overlay"][i], x, 350, 10, true);
    }
    text(
      hectares
        ? "Scene area   /   " + hectares.toFixed(4) + " ha"
        : "Predicted share by class",
      36,
      389,
      13,
      true,
    );
    classes.forEach((label, i) => {
      const y = 417 + 28 * i,
        share = r.distribution[i];
      doc
        .setFillColor(colors[i])
        .setDrawColor("#82948c")
        .rect(36, y - 9, 10, 10, "FD");
      text(label, 54, y);
      doc.setFillColor("#e6eee9").rect(145, y - 8, 220, 7, "F");
      if (share)
        doc.setFillColor("#39775c").rect(145, y - 8, 220 * share, 7, "F");
      text(percent(share), 378, y, 11, true);
      if (hectares) text((share * hectares).toFixed(3) + " ha", 449, y);
    });
    text("Observations", 36, 629, 14, true);
    let y = paragraph(notes[index], 651);
    if (!change && runs.length === 2) y = paragraph(notes.at(-1), y);
    if (hectares)
      paragraph(
        "Area estimates assume equal-area pixels and a matching full image footprint.",
        y,
      );
  }
  doc.save(
    "deepglobe-" +
      (change ? "change" : "report") +
      "-" +
      runs.map((run) => run.id).join("-") +
      ".pdf",
  );
}
