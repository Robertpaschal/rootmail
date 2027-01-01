"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/** One box that takes a file either way: dropped on it, or picked after a press. */
export function FileDrop({
  accept,
  label,
  fileName,
  onText,
}: {
  accept: string;
  /** What to bring, e.g. "Drop your CSV here, or press to choose it". */
  label: string;
  fileName?: string | null;
  onText: (text: string, file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = async (f: File | undefined) => {
    if (f) onText(await f.text(), f);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void take(e.dataTransfer.files[0]);
      }}
    >
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={cn(
          "flex min-h-20 w-full flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-2xl border border-dashed border-ink/25 px-4 py-4 text-center text-sm text-muted-foreground transition-colors hover:border-ink/50 hover:text-foreground",
          over && "border-solid border-brass-text bg-brass-tint text-foreground",
        )}
      >
        <Upload className="size-4 shrink-0" />
        {fileName ? (
          <>
            <span className="min-w-0 break-all font-medium text-foreground">{fileName}</span>
            <span>Choose another</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
