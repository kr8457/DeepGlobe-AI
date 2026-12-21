export const revalidate = 60;
export default async function Leaderboard() {
  let data = [],
    error = "";
  try {
    const r = await fetch(
      (process.env.API_SERVER_URL || "http://127.0.0.1:8000") +
        "/public/model-versions",
      { next: { revalidate: 60 } },
    );
    if (!r.ok) throw Error("Version service unavailable");
    data = await r.json();
  } catch {
    error = "Version service unavailable. Retry after backend startup.";
  }
  return (
    <>
      <h1>Model versions</h1>
      <p>Public release registry · refreshed every 60 seconds.</p>
      {error ? (
        <p className="error">{error}</p>
      ) : data.length ? (
        data.map((v) => (
          <section className="card" key={v.id}>
            {" "}
            {v.name} · Version {v.version} · {v.classes} classes
          </section>
        ))
      ) : (
        <p>No model loaded.</p>
      )}
    </>
  );
}
