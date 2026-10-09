"use client";

import { useEffect, useRef, useState } from "react";
import { readCards, type ReadResult } from "@/vision/cardReader";
import { LEARNED_EVENT, allTemplates, forgetLearned, learnedTemplates } from "./cardTemplates";

async function imageData(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Paste (Ctrl+V anywhere on the page), drop or choose a GGPoker screenshot; reports the cards it reads.
 * `message` comes from the parent, which knows how many cards made it into the slots.
 */
export function ScreenshotReader({ onRead, message }: { onRead: (r: ReadResult) => void; message: string | null }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [learned, setLearned] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  async function read(blob: Blob) {
    setError(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(blob);
    });
    try {
      onReadRef.current(readCards(await imageData(blob), allTemplates()));
    } catch {
      setError("Couldn't open that image.");
    }
  }
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    const count = () => setLearned(learnedTemplates().length);
    count();
    window.addEventListener(LEARNED_EVENT, count);
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"))?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void readRef.current(file);
    };
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener(LEARNED_EVENT, count);
    };
  }, []);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
        if (file) void read(file);
      }}
      className={`flex flex-wrap items-center gap-4 rounded-lg border border-dashed p-3 text-sm transition-colors ${
        dragging ? "border-accent bg-accent/10" : "border-line"
      }`}
    >
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL, nothing to optimise
        <img src={preview} alt="Your screenshot" className="max-h-28 rounded border border-line" />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div>
          <span className="font-semibold">Read a GGPoker screenshot:</span>{" "}
          <span className="text-muted">paste it (Ctrl+V), drop it here, or</span>{" "}
          <button type="button" onClick={() => fileInput.current?.click()} className="text-accent hover:underline">
            choose a file
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void read(file);
              e.target.value = "";
            }}
          />
        </div>
        {error ? <p className="text-grade-blunder">{error}</p> : message && <p className="text-muted">{message}</p>}
        {learned > 0 && (
          <p className="text-xs text-muted">
            Learned from your corrections: {learned} card{learned === 1 ? "" : "s"}.{" "}
            <button
              type="button"
              onClick={forgetLearned}
              className="hover:text-text hover:underline"
            >
              Forget them
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
