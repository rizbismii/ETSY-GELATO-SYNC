"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Contrast, Loader2, Sparkles, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProductArt } from "@/components/product-art";
import { DailyBatch } from "@/app/prints/daily-batch";
import { api } from "@/lib/api";
import type { DesignPrintifyTemplate } from "@/lib/design-templates";

type Template = {
  id: string;
  title: string;
  print: string;
  mockup: string;
  fileName: string;
  label: string;
  prompt: string;
  deskImage: string;
  added: boolean;
  catalog: boolean;
};

type Color = { name: string; uid: string; hex: string; imageUrl: string };

type Payload = {
  templates: Template[];
  colors: { line: string; colors: Color[] };
  openaiKeySet: boolean;
};

export function PrintsClient({ designTemplates }: { designTemplates: readonly DesignPrintifyTemplate[] }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState("live_hoodie_bloom");
  const [prompt, setPrompt] = useState("");
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [stamp, setStamp] = useState(0);
  const [printWidth, setPrintWidth] = useState("3852");
  const [printHeight, setPrintHeight] = useState("4398");
  const [printDpi, setPrintDpi] = useState("300");
  const [fixedHref, setFixedHref] = useState<string | null>(null);
  const [darkInk, setDarkInk] = useState("white");
  const [darkHref, setDarkHref] = useState<string | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<Payload>("/api/prints"));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = useMemo(
    () => data?.templates.find((row) => row.id === selected) || data?.templates[0],
    [data, selected],
  );

  useEffect(() => {
    setPrompt(current?.prompt || "");
    setPromptOpen(false);
  }, [current?.id, current?.prompt]);

  function bust(url?: string) {
    if (!url) return "";
    return `${url}?v=${stamp}`;
  }

  async function sendFile(path: string, extra: Record<string, string>, file?: File) {
    const form = new FormData();
    Object.entries(extra).forEach(([name, value]) => form.append(name, value));
    if (file) form.append("file", file);
    const response = await fetch(path, { method: "POST", body: form });
    const json = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(json.error || "Request failed");
    return json;
  }

  async function onFixGemini(file: File) {
    setBusy("gemini");
    try {
      const json = (await sendFile("/api/prints/fix-gemini", {
        width: printWidth,
        height: printHeight,
        dpi: printDpi,
      }, file)) as { href?: string; width?: number; height?: number; dpi?: number };
      const href = `${json.href}?v=${Date.now()}`;
      setFixedHref(href);
      setStamp(Date.now());
      toast.success(`Transparent print ready · ${json.width}×${json.height} at ${json.dpi} DPI`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onDarkGround(file: File) {
    setBusy("dark");
    try {
      const json = (await sendFile("/api/prints/dark-ground", { ink: darkInk }, file)) as { href?: string; ink?: string };
      const href = `${json.href}?v=${Date.now()}`;
      setDarkHref(href);
      setStamp(Date.now());
      toast.success(`Dark-background print ready · ${json.ink || darkInk} ink`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onUpload(file: File | undefined, mode: "replace" | "clean") {
    if (!current) return;
    setBusy("upload");
    try {
      await sendFile(
        "/api/prints/templates/image",
        { id: current.id, mode, title: current.title, prompt },
        file,
      );
      setStamp(Date.now());
      toast.success(mode === "clean" ? "Cleaned the desk image" : "Replaced the desk image");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onGenerate(file?: File) {
    if (!current) return;
    setBusy("generate");
    try {
      await sendFile(
        "/api/prints/templates/image",
        {
          id: current.id,
          mode: "generate",
          title: current.title,
          prompt,
          ...(key.trim() ? { openaiApiKey: key.trim() } : {}),
        },
        file,
      );
      setStamp(Date.now());
      toast.success("Generated a desk image");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onSavePrompt() {
    if (!current) return;
    setBusy("prompt");
    try {
      await api("/api/prints/templates", {
        method: "POST",
        body: JSON.stringify({ action: "save", id: current.id, title: current.title, prompt }),
      });
      toast.success("Prompt saved on this desk");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onAddTemplate() {
    setBusy("add");
    try {
      const result = await api<{ template: { id: string } }>("/api/prints/templates", {
        method: "POST",
        body: JSON.stringify({ action: "add", title: newTitle, prompt: newPrompt }),
      });
      setSelected(result.template.id);
      setAdding(false);
      setNewTitle("");
      setNewPrompt("");
      toast.success("Print template added on this desk");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onDeleteTemplate() {
    if (!current) return;
    const message = current.added
      ? "Delete this print template and its image from the desk? Printify, Etsy, and Shopify products stay as they are."
      : "Remove the desk prompt and image for this template? The catalog file and shop products stay as they are.";
    if (!window.confirm(message)) return;
    setBusy("delete");
    try {
      await api("/api/prints/templates", {
        method: "POST",
        body: JSON.stringify({ action: "delete", id: current.id }),
      });
      if (current.added) setSelected("live_hoodie_bloom");
      toast.success(current.added ? "Deleted that template from this desk" : "Removed the desk copy");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onSaveKey() {
    setBusy("key");
    try {
      await api("/api/prints/generate", { method: "PUT", body: JSON.stringify({ openaiApiKey: key }) });
      toast.success("Image key saved on this desk");
      setKey("");
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onPush() {
    if (!current) return;
    setBusy("push");
    try {
      const result = await api<{ notes?: string[] }>("/api/prints/push", {
        method: "POST",
        body: JSON.stringify({ listingId: current.id }),
      });
      toast.success(result.notes?.[0] || "Pushed print and official Printify photos");
      if (result.notes?.slice(1).length) toast.message(result.notes.slice(1, 4).join(" · "));
      setStamp(Date.now());
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Pressroom</p>
        <h1 className="font-heading text-3xl">Print templates</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Daily designs and desk images stay on this desk. They do not change Printify, Etsy, or Shopify
          products. Product photos stay official Printify colour mockups{data ? ` — ${data.colors.line}` : ""}.
        </p>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          <a className="underline" href="#daily-batch">
            Daily batch
          </a>
          <a className="underline" href="#image-tools">
            Image tools
          </a>
          <a className="underline" href="#print-templates">
            Print templates
          </a>
        </div>
      </div>

      <DailyBatch designTemplates={designTemplates} />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!error && (!data || !current) ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading print templates
        </p>
      ) : null}
      {data && current ? (
      <>
      <Card id="image-tools">
        <CardContent className="space-y-3 p-3">
          <div>
            <p className="font-medium">Fix a Gemini image</p>
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer text-foreground">How this works</summary>
              <p className="mt-1 leading-5">
                Gemini paints the transparency grid into the file, or stores the empty area as black.
                Upload that image here. Pressroom clears the background and keeps the drawing sharp.
                A photo app paints the empty area black; that black is not in the file. For a black or
                dark shirt, use Dark background: the light ground drops out, including white paper
                trapped inside the drawing, and every black line becomes the ink color you pick.
                Gold and red stay. In Printify, open Edit design, delete the old front image, then
                upload this file.
              </p>
            </details>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="print-width">Width (px)</Label>
              <Input id="print-width" value={printWidth} onChange={(event) => setPrintWidth(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="print-height">Height (px)</Label>
              <Input id="print-height" value={printHeight} onChange={(event) => setPrintHeight(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="print-dpi">DPI</Label>
              <Input id="print-dpi" value={printDpi} onChange={(event) => setPrintDpi(event.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              {busy === "gemini" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
              Fix Gemini image
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={Boolean(busy)}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onFixGemini(file);
                  event.target.value = "";
                }}
              />
            </Label>
            {fixedHref ? (
              <a className="text-sm underline" href={fixedHref} download="print-gemini-fixed.png">
                Download transparent print
              </a>
            ) : null}
            <Label htmlFor="dark-ink" className="text-sm">
              Ink
            </Label>
            <select
              id="dark-ink"
              value={darkInk}
              disabled={Boolean(busy)}
              onChange={(event) => setDarkInk(event.target.value)}
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="white">White</option>
              <option value="cream">Cream</option>
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
            </select>
            <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              {busy === "dark" ? <Loader2 className="size-4 animate-spin" /> : <Contrast className="size-4" />}
              Dark background
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={Boolean(busy)}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void onDarkGround(file);
                  event.target.value = "";
                }}
              />
            </Label>
            {darkHref ? (
              <a className="text-sm underline" href={darkHref} download={`print-dark-${darkInk}.png`}>
                Download dark-background print
              </a>
            ) : null}
          </div>
          {fixedHref ? (
            <ProductArt
              id={`gemini-fixed-${stamp}`}
              title="Fixed Gemini print"
              imageUrl={fixedHref}
              kind="print"
              fit="contain"
              className="aspect-square w-full max-w-40 rounded-lg bg-white"
            />
          ) : null}
          {darkHref ? (
            <ProductArt
              id={`dark-ground-${stamp}`}
              title="Dark background print"
              imageUrl={darkHref}
              kind="print"
              fit="contain"
              className="aspect-square w-full max-w-40 rounded-lg bg-neutral-950"
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-3">
          <ProductArt
            id="fern-puff-dtg"
            title="Grow with purpose puff DTG"
            imageUrl="/catalog/print-fern-puff-dtg.png"
            kind="print"
            fit="contain"
            className="size-16 rounded-md bg-white"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Puff DTG · Grow with purpose</p>
            <p className="text-xs leading-5 text-muted-foreground">
              3600×3600 px at 300 DPI, transparent ground, for a DTG print area. Hoodie and tee embroidery files stay
              as they are.
            </p>
            <a className="text-xs underline" href="/catalog/print-fern-puff-dtg.png" download="print-fern-puff-dtg.png">
              Download puff DTG print
            </a>
          </div>
        </CardContent>
      </Card>

      <div id="print-templates" className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="space-y-2">
          {data.templates.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setSelected(row.id)}
              className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${
                row.id === current.id ? "border-foreground bg-card" : "border-border bg-background"
              }`}
            >
              <p className="font-medium">{row.title}</p>
              <p className="text-[11px] text-muted-foreground">
                {row.added ? "On this desk" : row.fileName}
                {row.deskImage ? " · desk image" : ""}
              </p>
            </button>
          ))}
          <Button type="button" variant="outline" className="w-full" onClick={() => setAdding((open) => !open)}>
            Add print template
          </Button>
          {adding ? (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="new-template-title">Title</Label>
                <Input id="new-template-title" value={newTitle} onChange={(event) => setNewTitle(event.target.value)} />
              </div>
              <div>
                <Label htmlFor="new-template-prompt">Prompt</Label>
                <Textarea
                  id="new-template-prompt"
                  value={newPrompt}
                  rows={3}
                  onChange={(event) => setNewPrompt(event.target.value)}
                />
              </div>
              <Button type="button" onClick={() => void onAddTemplate()} disabled={Boolean(busy) || !newTitle.trim()}>
                {busy === "add" ? <Loader2 className="animate-spin" /> : null}
                Save on this desk
              </Button>
            </div>
          ) : null}
        </div>

        <div className="space-y-5">
          <Card>
            <CardContent className="grid gap-3 p-3 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">
                  {current.deskImage ? "Desk image" : "Print file"}
                </p>
                {current.deskImage || current.print ? (
                  <ProductArt
                    id={`${current.id}-print-${stamp}`}
                    title={`${current.title} print file`}
                    imageUrl={bust(current.deskImage || current.print)}
                    kind="print"
                    fit="contain"
                    className="aspect-square max-h-56 w-full rounded-lg"
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">No image on this desk yet.</p>
                )}
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {current.deskImage ? "Saved on this desk. " : ""}
                  {current.label}
                </p>
              </div>
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">
                  Official product photo
                </p>
                {current.mockup ? (
                  <ProductArt
                    id={`${current.id}-mockup-${stamp}`}
                    title={current.title}
                    imageUrl={bust(current.mockup)}
                    kind="mockup"
                    fit="contain"
                    className="aspect-square max-h-56 w-full rounded-lg"
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">This template is only on the desk.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">Prompt</p>
                  <p className="text-xs text-muted-foreground">
                    Saved on this desk. Generate writes the image here too.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={promptOpen ? "secondary" : "outline"}
                  aria-expanded={promptOpen}
                  onClick={() => setPromptOpen((open) => !open)}
                >
                  Edit prompt
                </Button>
              </div>
              {promptOpen ? (
                <Textarea
                  aria-label={`Prompt for ${current.title}`}
                  value={prompt}
                  placeholder="Add the prompt for this print template"
                  onChange={(event) => setPrompt(event.target.value)}
                  rows={3}
                />
              ) : (
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {prompt.trim() || "No prompt yet. Edit prompt to add one."}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void onSavePrompt()} disabled={Boolean(busy)}>
                  {busy === "prompt" ? <Loader2 className="animate-spin" /> : null}
                  Save prompt
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                <div>
                  <Label htmlFor="openai-key">Image key</Label>
                  <Input
                    id="openai-key"
                    type="password"
                    value={key}
                    onChange={(event) => setKey(event.target.value)}
                    placeholder={data.openaiKeySet ? "Saved on this desk" : "sk-…"}
                  />
                </div>
                <Button variant="outline" className="self-end" onClick={() => void onSaveKey()} disabled={Boolean(busy)}>
                  {busy === "key" ? <Loader2 className="animate-spin" /> : null}
                  Save key
                </Button>
                <Button className="self-end" onClick={() => void onGenerate()} disabled={Boolean(busy)}>
                  {busy === "generate" ? <Loader2 className="animate-spin" /> : <Sparkles className="size-4" />}
                  Generate
                </Button>
              </div>
              <Label className="flex cursor-pointer items-center gap-2 text-sm">
                <Upload className="size-4" />
                Generate from a reference image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void onGenerate(file);
                    event.target.value = "";
                  }}
                />
              </Label>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 p-3">
              <p className="text-xs text-muted-foreground">
                Replace saves a new image on this desk. Clean knocks out cream paper. Catalog files stay. Delete removes
                the desk copy only.
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-xs">
                  <Upload className="size-3.5" />
                  Replace image
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={Boolean(busy)}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void onUpload(file, "replace");
                      event.target.value = "";
                    }}
                  />
                </Label>
                <Label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-xs">
                  <Wand2 className="size-3.5" />
                  Replace and clean
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={Boolean(busy)}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void onUpload(file, "clean");
                      event.target.value = "";
                    }}
                  />
                </Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void onUpload(undefined, "clean")}
                  disabled={Boolean(busy) || !current.deskImage}
                >
                  {busy === "upload" ? <Loader2 className="animate-spin" /> : null}
                  Clean image
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void onDeleteTemplate()}
                  disabled={Boolean(busy) || (!current.added && !current.deskImage && !current.prompt)}
                >
                  {busy === "delete" ? <Loader2 className="animate-spin" /> : null}
                  {current.added ? "Delete from desk" : "Remove desk copy"}
                </Button>
                {current.catalog ? (
                  <Button size="sm" onClick={() => void onPush()} disabled={Boolean(busy)}>
                    {busy === "push" ? <Loader2 className="animate-spin" /> : null}
                    Push official catalog file
                  </Button>
                ) : null}
              </div>
              {current.catalog ? (
                <p className="text-xs text-muted-foreground">
                  Push official catalog file sends the catalog print already on disk. It does not send
                  the desk image, and it does not run on its own.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">
              Shared colours for this and upcoming products
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {data.colors.colors.map((color) => (
                <div key={color.uid} className="overflow-hidden rounded-lg border border-border">
                  <ProductArt
                    id={`color-${color.uid}-${stamp}`}
                    title={color.name}
                    imageUrl={bust(color.imageUrl)}
                    kind="mockup"
                    fit="contain"
                    className="aspect-square w-full"
                  />
                  <p className="flex items-center gap-2 px-2 py-1.5 text-xs">
                    <span className="size-3 rounded-full border border-black/10" style={{ background: color.hex }} />
                    {color.name}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      </>
      ) : null}
    </div>
  );
}
