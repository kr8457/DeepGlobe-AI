import { area } from "@turf/area";
import { kinks } from "@turf/kinks";

export const units = { ha: 1, acres: 2.47105381467, "km²": 0.01 };
export const measure = (ha, unit) =>
  (ha * units[unit]).toLocaleString("en-US", { maximumSignificantDigits: 6 }) +
  " " +
  unit;

export function coordinates(value) {
  const words = value.trim().split(/[,\s]+/);
  const [lat, lon] = words.map(Number);
  if (
    words.length !== 2 ||
    !words.every((w) => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(w)) ||
    Math.abs(lat) > 85 ||
    Math.abs(lon) > 180
  )
    throw Error(
      "Enter latitude between -85 and 85, then longitude between -180 and 180.",
    );
  return [lat, lon];
}

export function boundary(points) {
  if (points.length < 3) return null;
  if (points.length > 300) throw Error("Use up to 300 corners.");
  const lngs = points.map((p) => p[1]);
  if (Math.max(...lngs) - Math.min(...lngs) >= 180)
    throw Error("Split boundaries at the international date line.");
  if (new Set(points.map(String)).size !== points.length)
    throw Error("Remove duplicate corners.");
  const geometry = {
    type: "Polygon",
    coordinates: [[...points, points[0]].map(([lat, lon]) => [lon, lat])],
  };
  if (kinks(geometry).features.length)
    throw Error("The boundary crosses itself. Undo a corner or move it.");
  const hectares = area(geometry) / 10000;
  if (!(hectares > 0)) throw Error("Draw a shape with a nonzero area.");
  return { geometry, hectares };
}
