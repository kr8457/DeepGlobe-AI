"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../lib/api";

export function useFetch(path) {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const active = useRef(null);
  const refresh = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState((previous) => ({ ...previous, loading: true, error: "" }));
    try {
      const data = await api(path, { signal: controller.signal });
      if (!controller.signal.aborted)
        setState({ data, loading: false, error: "" });
    } catch (error) {
      if (!controller.signal.aborted)
        setState({ data: null, loading: false, error: error.message });
    }
  }, [path]);
  useEffect(() => {
    refresh();
    return () => active.current?.abort();
  }, [refresh]);
  return { ...state, refresh };
}
