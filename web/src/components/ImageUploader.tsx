"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, ImagePlus, Loader2, X } from "lucide-react";
import { api, errorMessage, type UploadPurpose } from "@/lib/api";
import { Alert } from "./ui";

// Reusable R2 uploader. The browser presigns a PUT, uploads the bytes straight
// to R2, then renders a presigned GET thumbnail. `value` is the list of stored
// keys; `onChange` receives the new list on every add/remove. No-custody: the
// bytes never touch our API.

const ACCEPT: Record<UploadPurpose, string> = {
  portfolio: "image/jpeg,image/png,image/webp",
  job: "image/jpeg,image/png,image/webp",
  kyc: "image/jpeg,image/png,image/webp,application/pdf",
};

function extOf(file: File): string {
  const fromName = file.name.includes(".") ? file.name.split(".").pop()! : "";
  if (fromName) return fromName;
  return file.type === "application/pdf" ? "pdf" : file.type.split("/")[1] ?? "bin";
}

const isPdfKey = (key: string) => key.toLowerCase().endsWith(".pdf");

export function ImageUploader({
  purpose,
  value,
  onChange,
  max = 10,
  label,
  hint,
}: {
  purpose: UploadPurpose;
  value: string[];
  onChange: (keys: string[]) => void;
  max?: number;
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Fetch a presigned GET for any key we don't yet have a thumbnail URL for.
  useEffect(() => {
    let cancelled = false;
    for (const key of value) {
      if (urls[key]) continue;
      api
        .mediaUrl(key)
        .then((r) => {
          if (!cancelled) setUrls((m) => (m[key] ? m : { ...m, [key]: r.url }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [value, urls]);

  const uploadOne = useCallback(
    async (file: File) => {
      const { key, uploadUrl } = await api.presign({ purpose, contentType: file.type, ext: extOf(file) });
      const res = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": file.type }, body: file });
      if (!res.ok) throw new Error("upload_failed");
      return key;
    },
    [purpose],
  );

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setErr("");
    const room = max - value.length;
    const picked = Array.from(files).slice(0, Math.max(0, room));
    if (picked.length === 0) {
      setErr(`You can add up to ${max}.`);
      return;
    }
    setBusy(true);
    const added: string[] = [];
    try {
      for (const file of picked) {
        if (!ACCEPT[purpose].split(",").includes(file.type)) {
          setErr("That file type isn't supported.");
          continue;
        }
        added.push(await uploadOne(file));
      }
      if (added.length) onChange([...value, ...added]);
    } catch (e) {
      setErr(errorMessage(e) === "Something went wrong." ? "Upload failed. Try again." : errorMessage(e));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function remove(key: string) {
    onChange(value.filter((k) => k !== key));
  }

  const full = value.length >= max;

  return (
    <div className="mb-4">
      {label && <p className="mb-1.5 text-sm font-medium text-fg">{label}</p>}
      {err && <div className="mb-2"><Alert>{err}</Alert></div>}
      <div className="flex flex-wrap gap-3">
        {value.map((key) => (
          <div key={key} className="relative h-20 w-20 overflow-hidden rounded-lg border border-line bg-bg-subtle">
            {isPdfKey(key) ? (
              <a
                href={urls[key] ?? "#"}
                target="_blank"
                rel="noreferrer"
                className="flex h-full w-full flex-col items-center justify-center gap-1 text-fg-muted"
              >
                <FileText className="h-6 w-6" />
                <span className="text-[10px]">PDF</span>
              </a>
            ) : urls[key] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[key]} alt="upload" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-fg-muted">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            )}
            <button
              type="button"
              aria-label="Remove"
              onClick={() => remove(key)}
              className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {!full && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line text-fg-muted transition-colors hover:border-accent hover:text-accent-strong disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
            <span className="text-[10px]">{busy ? "Uploading" : "Add"}</span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT[purpose]}
        multiple={purpose !== "kyc"}
        className="hidden"
        onChange={(e) => onFiles(e.target.files)}
      />
      {hint && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
    </div>
  );
}
