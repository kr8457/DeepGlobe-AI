"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "../lib/api";

const workspaceLinks = [
  ["/overview", "Overview"],
  ["/dashboard", "Analyze"],
  ["/map", "Map"],
  ["/change", "Compare dates"],
  ["/metrics", "Metrics"],
  ["/history", "History"],
  ["/projects", "Projects"],
];

function NavLink({ href, children }) {
  const path = usePathname();
  return (
    <Link href={href} aria-current={path === href ? "page" : undefined}>
      {children}
    </Link>
  );
}

export function Navbar() {
  const path = usePathname();
  const [auth, setAuth] = useState(false);
  useEffect(() => setAuth(Boolean(sessionStorage.getItem("token"))), [path]);

  return (
    <nav aria-label="Main navigation">
      <Link href="/" className="brand">
        <span className="brand-mark" aria-hidden="true">
          ◈
        </span>
        DeepGlobe AI
      </Link>
      <div>
        <NavLink href="/model-docs">Model guide</NavLink>
        <NavLink href="/leaderboard">Models</NavLink>
        {auth ? (
          <>
            <NavLink href="/overview">Workspace</NavLink>
            <button
              className="secondary compact"
              onClick={() => {
                sessionStorage.removeItem("token");
                sessionStorage.removeItem("study");
                sessionStorage.removeItem("nextPage");
                location.href = "/login";
              }}
            >
              Sign out
            </button>
          </>
        ) : (
          <NavLink href="/login">Sign in</NavLink>
        )}
      </div>
    </nav>
  );
}

export function Card({ title, children }) {
  return (
    <section className="card">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

export function FormInput({ label, ...props }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}

export function Loader() {
  return <p role="status">Loading…</p>;
}

export function ErrorMessage({ error }) {
  return error ? (
    <p role="alert" className="error">
      {error}
    </p>
  ) : null;
}

export function EmptyState({ children }) {
  return <p className="muted">{children || "No records yet."}</p>;
}

export function ChartCard({ title, children }) {
  return <Card title={title}>{children}</Card>;
}

export function State({ query, children }) {
  if (query.loading) return <Loader />;
  if (query.error) return <ErrorMessage error={query.error} />;
  if (!query.data || (Array.isArray(query.data) && !query.data.length))
    return <EmptyState />;
  return children;
}

export function ProtectedRoute({ children }) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!sessionStorage.getItem("token")) {
      sessionStorage.setItem("nextPage", location.pathname);
      router.replace("/login");
      return;
    }
    api("/me")
      .then((account) => {
        if (sessionStorage.getItem("studyOwner") !== account.id)
          sessionStorage.removeItem("study");
        sessionStorage.setItem("studyOwner", account.id);
        setUser(account);
      })
      .catch((error) => setError(error.message));
  }, [router]);

  if (error) return <ErrorMessage error={error} />;
  if (!user) return <Loader />;

  return (
    <>
      <nav className="subnav" aria-label="Workspace navigation">
        {workspaceLinks.map(([href, label]) => (
          <NavLink key={href} href={href}>
            {label}
          </NavLink>
        ))}
        {user.role === "admin" && <NavLink href="/admin">Admin</NavLink>}
      </nav>
      {children}
    </>
  );
}
