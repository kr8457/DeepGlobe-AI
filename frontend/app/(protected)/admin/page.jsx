"use client";

import { useState } from "react";
import { api } from "../../../lib/api";
import { useFetch } from "../../../hooks/useFetch";
import { ModelSelect, useModels } from "../../../components/ModelSelect";
import { State, Card, ErrorMessage } from "../../../components/UI";

export default function Admin() {
  const users = useFetch("/admin/users");
  const logs = useFetch("/admin/logs");
  const catalog = useModels("/admin/models");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  async function action(path, options = { method: "POST" }) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await api(path, options));
      if (path.startsWith("/admin/model/reload")) await catalog.refresh();
      await users.refresh();
      await logs.refresh();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  const modelQuery = catalog.selected
    ? "?model_id=" + encodeURIComponent(catalog.selected.id)
    : "";

  return (
    <>
      <h1>Administration</h1>
      <ErrorMessage error={error} />
      <Card title="Pipeline operations">
        <ModelSelect catalog={catalog} disabled={busy} />
        <div className="actions">
          {["gather", "clean", "features"].map((stage) => (
            <button
              disabled={busy}
              key={stage}
              onClick={() => action("/admin/pipeline/" + stage)}
            >
              {stage}
            </button>
          ))}
          <button
            disabled={busy || !catalog.selected?.ready}
            onClick={() => action("/admin/pipeline/evaluate" + modelQuery)}
          >
            evaluate
          </button>
          <button
            disabled={busy || !catalog.selected}
            onClick={() => action("/admin/model/reload" + modelQuery)}
          >
            Reload model
          </button>
        </div>
        {busy && <p>Running… keep this page open.</p>}
        {result && <pre>{JSON.stringify(result, null, 2)}</pre>}
      </Card>
      <Card title="Users">
        <State query={users}>
          {users.data?.map((user) => (
            <p key={user.id}>
              {user.email} · {user.role} ·{" "}
              <button
                disabled={busy}
                onClick={() =>
                  action("/admin/users/" + user.id, {
                    method: "PUT",
                    body: JSON.stringify({ is_active: !user.is_active }),
                  })
                }
              >
                {user.is_active ? "Deactivate" : "Activate"}
              </button>
            </p>
          ))}
        </State>
      </Card>
      <Card title="All prediction logs">
        <State query={logs}>
          {logs.data?.map((record) => (
            <p key={record.id}>
              {record.user_id} · {record.input.filename} · {record.timestamp}
            </p>
          ))}
        </State>
      </Card>
    </>
  );
}
