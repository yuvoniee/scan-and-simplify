"use client";

import { useRef } from "react";
import { FileImage, FileText, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCEPT_ATTR } from "@/lib/extraction/constants";

function prettySize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function prettyType(file: File) {
  if (file.type === "application/pdf") return "PDF document";
  if (file.type === "image/png") return "PNG image";
  if (file.type === "image/jpeg") return "JPEG image";
  return file.type || "Unknown type";
}

export function FileSummary({
  file,
  onRemove,
  onReplace,
  disabled,
}: {
  file: File;
  onRemove?: () => void;
  onReplace?: (f: File) => void;
  disabled?: boolean;
}) {
  const replaceRef = useRef<HTMLInputElement>(null);
  const isPdf = file.type === "application/pdf";
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
      <span className="flex size-10 items-center justify-center rounded-lg bg-sage-100 text-teal-900">
        {isPdf ? <FileText className="size-5" /> : <FileImage className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-teal-900">{file.name}</p>
        <p className="text-xs text-muted">
          {prettyType(file)} · {prettySize(file.size)}
        </p>
      </div>
      {onReplace && (
        <>
          <Button variant="outline" size="sm" disabled={disabled} onClick={() => replaceRef.current?.click()}>
            <RefreshCw /> Replace
          </Button>
          <input
            ref={replaceRef}
            type="file"
            accept={ACCEPT_ATTR}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onReplace(f);
            }}
          />
        </>
      )}
      {onRemove && (
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onRemove} aria-label="Remove file">
          <Trash2 /> <span className="hidden sm:inline">Remove</span>
        </Button>
      )}
    </div>
  );
}

export function DocumentPreview({ file, url, className }: { file: File; url: string; className?: string }) {
  if (file.type === "application/pdf") {
    return (
      <object data={url} type="application/pdf" className={`h-[520px] w-full rounded-xl border border-line bg-sage-50 ${className ?? ""}`} aria-label="PDF preview">
        <p className="p-4 text-sm text-muted">PDF preview isn&apos;t supported in this browser.</p>
      </object>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- local blob URL
    <img src={url} alt="Original report" className={`w-full rounded-xl border border-line bg-sage-50 object-contain ${className ?? ""}`} />
  );
}
