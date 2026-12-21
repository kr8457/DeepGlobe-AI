export const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
async function request(path, options = {}) {
  const token =
    typeof window !== "undefined" ? sessionStorage.getItem("token") : null;
  const res = await fetch(base + path, {
    ...options,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body &&
      !(options.body instanceof FormData) &&
      !(options.body instanceof URLSearchParams)
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
  });
  if (res.status === 401 && token) {
    sessionStorage.removeItem("token");
    window.location.href = "/login";
  }
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(
      typeof e.detail === "string"
        ? e.detail
        : `Request failed (${res.status})`,
    );
  }
  return res;
}
export async function api(path, options) {
  const response = await request(path, options);
  return response.status === 204 ? null : response.json();
}
export async function apiBlob(path, options) {
  return (await request(path, options)).blob();
}
export const classes = [
  "Urban",
  "Agriculture",
  "Rangeland",
  "Forest",
  "Water",
  "Barren",
  "Unknown",
];
export const colors = [
  "#00ffff",
  "#ffff00",
  "#ff00ff",
  "#00ff00",
  "#0000ff",
  "#ffffff",
  "#000000",
];
