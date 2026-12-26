"use client";

import { FileText } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ui/panel";

export type Uploaded = { id: string; name: string };

const MOST_BYTES = 4 * 1024 * 1024;

/** Picks one PDF and sends it straight away. */
export function Upload({ kind, label, files, onDone }: { kind: "business" | "loan"; label: string; files: Uploaded[]; onDone: (file: Uploaded) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(file: File) {
    if (file.size > MOST_BYTES) return setProblem("That file is over 4 MB. Save a smaller PDF and try again.");
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/files?kind=${kind}`, { method: "POST", headers: { "x-file-name": encodeURIComponent(file.name), "content-type": "application/pdf" }, body: file });
      const answer = (await response.json()) as Uploaded | { problem: string };
      if ("problem" in answer) setProblem(answer.problem);
      else onDone(answer);
    } catch {
      setProblem("The upload didn’t work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {files.length > 0 && (
        <ul className="mb-3 grid gap-2">
          {files.map(({ id, name }) => (
            <li key={id} className="flex min-h-12 items-center gap-3 rounded-base bg-tile px-4 py-2 text-[15px] wrap-anywhere">
              <FileText aria-hidden="true" className="size-5 shrink-0" />
              {name}
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const [file] = e.target.files ?? [];
          e.target.value = "";
          if (file) void send(file);
        }}
      />
      <Button variant="neutral" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Uploading" : label}
      </Button>
      <p className="mt-1.5 text-sm text-muted">One PDF, up to 4 MB.</p>
      <Problem>{problem}</Problem>
    </div>
  );
}
