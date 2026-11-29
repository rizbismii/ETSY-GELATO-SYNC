import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { cleanEmbroideryPrint } from "@/lib/print-studio";

/** Knock out a paper ground. The cleaned file is returned and nothing is written under public/. */
export async function cleanedPngBytes(bytes: Uint8Array, size?: { width: number; height: number }) {
  const scratch = await mkdtemp(path.join(tmpdir(), "fernora-print-"));
  try {
    const source = path.join(scratch, "source.png");
    const dest = path.join(scratch, "clean.png");
    await writeFile(source, bytes);
    await cleanEmbroideryPrint(source, dest, size);
    return new Uint8Array(await readFile(dest));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
