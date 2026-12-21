"use client";

import Link from "next/link";
import { useState } from "react";
import { useFetch } from "../../../hooks/useFetch";
import { api } from "../../../lib/api";
import { ErrorMessage, FormInput, State } from "../../../components/UI";

export default function Projects() {
  const projects = useFetch("/projects?limit=100");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function edit(project) {
    setEditing(project?.id ?? null);
    setTitle(project?.title ?? "");
    setDescription(project?.description ?? "");
    setError("");
  }

  async function save(event) {
    event.preventDefault();
    if (!title.trim()) {
      setError("Enter a project title.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(editing ? "/projects/" + editing : "/projects", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
        }),
      });
      edit(null);
      await projects.refresh();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(project) {
    if (
      !window.confirm(
        'Delete "' +
          project.title +
          '"? Its predictions will still be in history.',
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api("/projects/" + project.id, { method: "DELETE" });
      if (editing === project.id) edit(null);
      await projects.refresh();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="workspace-header">
        <div>
          <h1>Analysis projects</h1>
          <p>Group runs by study area, survey, or experiment.</p>
        </div>
      </header>
      <ErrorMessage error={error} />
      <div className="project-layout">
        <section className="card">
          <h2>{editing ? "Edit project" : "New project"}</h2>
          <form onSubmit={save}>
            <FormInput
              label="Title"
              required
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <label>
              Description
              <textarea
                maxLength={2000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <div className="actions">
              <button disabled={busy}>
                {editing ? "Save changes" : "Create project"}
              </button>
              {editing && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => edit(null)}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
        <section aria-label="Saved projects">
          <State query={projects}>
            <div className="project-cards">
              {projects.data?.map((project) => (
                <article className="card" key={project.id}>
                  <h2>{project.title}</h2>
                  {project.description && (
                    <p className="muted">{project.description}</p>
                  )}
                  <div className="actions">
                    <Link
                      className="button compact"
                      href={"/dashboard?project=" + project.id}
                    >
                      Analyze
                    </Link>
                    <Link
                      className="button secondary compact"
                      href={"/history?project=" + project.id}
                    >
                      View runs
                    </Link>
                    <button
                      className="secondary compact"
                      disabled={busy}
                      onClick={() => edit(project)}
                    >
                      Edit
                    </button>
                    <button
                      className="secondary compact"
                      disabled={busy}
                      onClick={() => remove(project)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </State>
        </section>
      </div>
    </>
  );
}
