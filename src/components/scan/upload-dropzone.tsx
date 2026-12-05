"use client";

import { useRef, useState } from "react";
import { Camera, FileImage, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCEPT_ATTR, MAX_UPLOAD_MB } from "@/lib/extraction/constants";
import { cn } from "@/lib/utils";

export function UploadDropzone({ onFile }: { onFile: (file: File) => void }) {
  const [dragging, setDragging] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  function take(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (f) onFile(f);
  }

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
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={cn(
        "flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
        dragging ? "border-teal-700 bg-sage-100" : "border-sage-200 bg-sage-50"
      )}
    >
      <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-surface text-teal-900 shadow-card">
        <FileImage className="size-7" />
      </div>
      <p className="text-lg font-semibold text-teal-900">Capture or upload a report</p>
      <p className="mt-1 text-sm text-muted">
        <span className="hidden sm:inline">Drag a file here, or choose one. </span>JPG, PNG or PDF · up to {MAX_UPLOAD_MB} MB
      </p>
      <div className="mt-6 flex w-full max-w-sm flex-col gap-3 sm:flex-row">
        <Button size="lg" className="flex-1" onClick={() => cameraRef.current?.click()}>
          <Camera /> Take photo
        </Button>
        <Button size="lg" variant="outline" className="flex-1" onClick={() => uploadRef.current?.click()}>
          <Upload /> Choose file
        </Button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={take} />
      <input ref={uploadRef} type="file" accept={ACCEPT_ATTR} className="sr-only" tabIndex={-1} aria-hidden onChange={take} />
    </div>
  );
}
