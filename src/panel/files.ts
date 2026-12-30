import { LIMITS } from "../core/limits.ts";
import type { Snapshot } from "../core/model.ts";
import { parseSnapshot, SnapshotError } from "../core/snapshot-file.ts";

export async function openSnapshot(file: File): Promise<Snapshot> {
  // A character needs at least one byte in most files and at most three.
  if (file.size > LIMITS.fileLength * 3) throw new SnapshotError("The snapshot is too large.");
  return parseSnapshot(await file.text());
}

export function saveFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileName = (label: string, extension: string): string => {
  const base = label.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return `${base || "snapshot"}.${extension}`;
};
