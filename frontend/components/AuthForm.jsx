"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "../lib/api";
import { Card, FormInput, ErrorMessage } from "./UI";
export default function AuthForm({ register = false }) {
  const [name, N] = useState(""),
    [email, E] = useState(""),
    [password, P] = useState(""),
    [error, X] = useState(""),
    [busy, B] = useState(false);
  const router = useRouter();
  async function submit(e) {
    e.preventDefault();
    X("");
    if (register && (!/[a-z]/i.test(password) || !/[0-9]/.test(password))) {
      X("Password needs letters and numbers");
      return;
    }
    B(true);
    try {
      if (register) {
        await api("/register", {
          method: "POST",
          body: JSON.stringify({ name, email, password }),
        });
        router.push("/login");
      } else {
        const result = await api("/token", {
          method: "POST",
          body: new URLSearchParams({ username: email, password }),
        });
        sessionStorage.setItem("token", result.access_token);
        const next = sessionStorage.getItem("nextPage");
        sessionStorage.removeItem("nextPage");
        router.push(
          [
            "/dashboard",
            "/change",
            "/map",
            "/overview",
            "/projects",
            "/history",
            "/metrics",
            "/admin",
          ].includes(next)
            ? next
            : "/overview",
        );
      }
    } catch (e) {
      X(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <Card title={register ? "Create account" : "Sign in"}>
      <form onSubmit={submit}>
        {register && (
          <FormInput
            label="Name"
            value={name}
            onChange={(e) => N(e.target.value)}
            required
            minLength={2}
          />
        )}
        <FormInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => E(e.target.value)}
          required
        />
        <FormInput
          label="Password"
          type="password"
          value={password}
          onChange={(e) => P(e.target.value)}
          required
          minLength={register ? 10 : 1}
        />
        <ErrorMessage error={error} />
        <button disabled={busy}>
          {busy ? "Submitting…" : register ? "Register" : "Login"}
        </button>
      </form>
      <p>
        <a href={register ? "/login" : "/register"}>
          {register ? "Already registered? Sign in" : "Create an account"}
        </a>
      </p>
    </Card>
  );
}
