"use client";

import { useState } from "react";

import type { Result } from "@/app/actions";

/** Runs one server action at a time and keeps its problem, if it has one. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run<T>(work: () => Promise<Result<T>>): Promise<{ value: T } | null> {
    if (busy) return null;
    setBusy(true);
    setProblem(null);
    try {
      const result = await work();
      if (result.ok) return { value: result.value };
      setProblem(result.problem);
    } catch {
      setProblem("The connection dropped. Try again.");
    } finally {
      setBusy(false);
    }
    return null;
  }

  return { busy, problem, setProblem, run };
}
