"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProductArt } from "@/components/product-art";
import { api } from "@/lib/api";
import {
  DAILY_THEMES,
  DAILY_THEME_META,
  DAILY_WORD_OPTIONS,
  FERNORA_COLLAR_PRINT,
  applySoldTemplate,
  dailyBatchLabel,
  designsForThemes,
  designsToSave,
  markClean,
  markGlanced,
  prepareDailyBatch,
  type DailyLettering,
  type DailyTheme,
  type ReviewMark,
} from "@/lib/daily-batch";
import {
  CODED_BLANK_LIMIT_NOTE,
  printifyTemplateNotice,
  type DesignPrintifyTemplate,
} from "@/lib/design-templates";

type DeskDesign = { id: string; prompt: string; hasImage: boolean };

function deskMockupIds(media: string[], templateKey: string) {
  const suffix = `-${templateKey}-mockup.png`;
  const ids: Record<string, boolean> = {};
  for (const name of media) {
    const base = name.split(/[/\\]/).pop() || "";
    if (!base.endsWith(suffix)) continue;
    ids[base.slice(0, -suffix.length)] = true;
  }
  return ids;
}

/** A desk PNG counts even when that design has no JSON record yet. Mockup files do not. */
function deskImageIds(result: { designs?: DeskDesign[]; media?: string[] }) {
  const pics: Record<string, boolean> = {};
  for (const row of result.designs || []) {
    if (row.hasImage) pics[row.id] = true;
  }
  for (const name of result.media || []) {
    const baseName = name.split(/[/\\]/).pop() || "";
    if (!/\.(png|jpe?g|webp)$/i.test(baseName) || /-mockup\.png$/i.test(baseName)) continue;
    pics[baseName.replace(/\.(png|jpe?g|webp)$/i, "")] = true;
  }
  return pics;
}

export function DailyBatch({ designTemplates }: { designTemplates: readonly DesignPrintifyTemplate[] }) {
  const [mode, setMode] = useState<DailyLettering["mode"]>("none");
  const [phrases, setPhrases] = useState<Partial<Record<DailyTheme, string>>>({});
  const [themes, setThemes] = useState<DailyTheme[]>([...DAILY_THEMES]);
  const [templateId, setTemplateId] = useState("");
  const [reviews, setReviews] = useState<Record<string, ReviewMark>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savedPrompts, setSavedPrompts] = useState<Record<string, string>>({});
  const [images, setImages] = useState<Record<string, boolean>>({});
  const [stickSaved, setStickSaved] = useState(true);
  const [saved, setSaved] = useState<string[]>([]);
  const [deskCount, setDeskCount] = useState(0);
  const [stamp, setStamp] = useState(0);
  const [editDescription, setEditDescription] = useState("");
  const [templateImage, setTemplateImage] = useState(false);
  const [media, setMedia] = useState<string[]>([]);
  const [busy, setBusy] = useState<
    "push" | "clear" | "submit" | "prompt" | "image" | "delete" | "template" | "edit" | "mockup" | null
  >(null);
  const label = useMemo(() => dailyBatchLabel(), []);
  const template = designTemplates.find((row) => row.id === templateId) || null;
  const templateKey = templateId || "own-blank";
  const templateNotice = printifyTemplateNotice(template);
  const mockups = useMemo(() => deskMockupIds(media, templateKey), [media, templateKey]);

  const lettering = useMemo<DailyLettering>(
    () => (mode === "none" ? { mode: "none" } : { mode: "words", phrases }),
    [mode, phrases],
  );
  const prepared = useMemo(() => {
    const rows = prepareDailyBatch(lettering);
    return templateId ? applySoldTemplate(rows, templateId, designTemplates) : rows;
  }, [designTemplates, lettering, templateId]);
  const visible = useMemo(() => designsForThemes(prepared, themes), [prepared, themes]);
  const clean = useMemo(() => designsToSave(visible, reviews), [visible, reviews]);
  const withWords = visible.filter((row) => row.lettering).length;

  function promptText(id: string, generated: string) {
    if (drafts[id] !== undefined) return drafts[id];
    if (stickSaved && savedPrompts[id]) return savedPrompts[id];
    return generated;
  }

  function promptMap() {
    return Object.fromEntries(visible.map((row) => [row.id, promptText(row.id, row.prompt)]));
  }

  useEffect(() => {
    void api<{ files: string[]; designs?: DeskDesign[]; media?: string[] }>("/api/prints/daily")
      .then((result) => {
        setSaved(result.files);
        setMedia(result.media || []);
        setDeskCount(result.media?.length ?? result.files.length);
        const prompts: Record<string, string> = {};
        for (const row of result.designs || []) {
          if (row.prompt) prompts[row.id] = row.prompt;
        }
        setSavedPrompts(prompts);
        setImages(deskImageIds(result));
      })
      .catch(() => setSaved([]));
  }, []);

  useEffect(() => {
    let live = true;
    void fetch(`/api/prints/daily/template-image?id=${encodeURIComponent(templateKey)}`)
      .then((response) => {
        if (live) setTemplateImage(response.ok);
      })
      .catch(() => {
        if (live) setTemplateImage(false);
      });
    return () => {
      live = false;
    };
  }, [templateKey, stamp]);

  function resetReview() {
    setReviews({});
    setDrafts({});
    setStickSaved(false);
  }

  function setLetteringMode(next: DailyLettering["mode"]) {
    setMode(next);
    if (next === "none") setPhrases({});
    resetReview();
  }

  function pickLine(theme: DailyTheme, line: string) {
    setMode("words");
    setPhrases((current) => {
      const next = { ...current };
      if (next[theme] === line) delete next[theme];
      else next[theme] = line;
      return next;
    });
    resetReview();
  }

  function toggleTheme(theme: DailyTheme) {
    setThemes((current) =>
      current.includes(theme) ? current.filter((item) => item !== theme) : [...current, theme],
    );
  }

  async function refreshDesk() {
    const result = await api<{ files: string[]; designs?: DeskDesign[]; media?: string[] }>("/api/prints/daily");
    setSaved(result.files);
    setMedia(result.media || []);
    setDeskCount(result.media?.length ?? result.files.length);
    const prompts: Record<string, string> = {};
    for (const row of result.designs || []) {
      if (row.prompt) prompts[row.id] = row.prompt;
    }
    setSavedPrompts(prompts);
    setImages(deskImageIds(result));
  }

  async function onPush() {
    if (!clean.length) return;
    setBusy("push");
    try {
      const visibleReviews = Object.fromEntries(visible.map((row) => [row.id, reviews[row.id]]));
      const result = await api<{ saved: string[]; files: string[] }>("/api/prints/daily", {
        method: "POST",
        body: JSON.stringify({ action: "push", lettering, reviews: visibleReviews, templateId, prompts: promptMap() }),
      });
      setSaved(result.files);
      await refreshDesk();
      toast.success(`Saved ${result.saved.length} clean design${result.saved.length === 1 ? "" : "s"} on this desk`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onSubmit() {
    if (!clean.length) return;
    setBusy("submit");
    try {
      const visibleReviews = Object.fromEntries(visible.map((row) => [row.id, reviews[row.id]]));
      const result = await api<{ created: string[]; left: string[] }>("/api/prints/submit", {
        method: "POST",
        body: JSON.stringify({ lettering, reviews: visibleReviews, templateId, prompts: promptMap() }),
      });
      const created = result.created?.length || 0;
      const left = result.left?.length || 0;
      toast.success(
        created
          ? `Created ${created} unpublished Printify product${created === 1 ? "" : "s"}. The existing catalog was not published.`
          : left
            ? `${left} already on Printify and left as ${left === 1 ? "it is" : "they are"}.`
            : "Nothing new was submitted",
      );
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onClear() {
    setBusy("clear");
    try {
      const result = await api<{ removed: string[] }>("/api/prints/daily", {
        method: "POST",
        body: JSON.stringify({ action: "clear" }),
      });
      setDrafts({});
      await refreshDesk();
      toast.success(
        result.removed.length
          ? `Cleared ${result.removed.length} old desk design file${result.removed.length === 1 ? "" : "s"}`
          : "No old desk designs to clear",
      );
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onUploadTemplate(file: File) {
    setBusy("template");
    try {
      const form = new FormData();
      form.append("templateId", templateKey);
      form.append("file", file);
      const response = await fetch("/api/prints/daily/template-image", { method: "POST", body: form });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Request failed");
      setTemplateImage(true);
      setStamp(Date.now());
      toast.success("Product image saved on this desk");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onMockup(id: string) {
    setBusy("mockup");
    try {
      const result = await api<{ file: string; publish: boolean }>("/api/prints/daily/mockup", {
        method: "POST",
        body: JSON.stringify({ id, templateId: templateKey }),
      });
      if (result.publish !== false) throw new Error("Mockup stays on this desk");
      setMedia((current) => (current.includes(result.file) ? current : [...current, result.file]));
      setStamp(Date.now());
      await refreshDesk();
      toast.success("Product mockup saved on this desk");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onEditImage() {
    setBusy("edit");
    try {
      const form = new FormData();
      form.append("templateId", templateKey);
      form.append("description", editDescription);
      form.append("mode", mode);
      const response = await fetch("/api/prints/daily/edit", { method: "POST", body: form });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Request failed");
      setTemplateImage(true);
      setStamp(Date.now());
      toast.success("Edited the product image on this desk");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onSavePrompt(id: string, prompt: string) {
    setBusy("prompt");
    try {
      await api("/api/prints/daily", {
        method: "POST",
        body: JSON.stringify({ action: "prompt", id, prompt, lettering, templateId }),
      });
      setSavedPrompts((current) => ({ ...current, [id]: prompt }));
      toast.success("Prompt saved on this desk");
      await refreshDesk();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function sendImage(id: string, mode: "replace" | "clean", file?: File) {
    setBusy("image");
    try {
      const form = new FormData();
      form.append("id", id);
      form.append("mode", mode);
      if (templateId) form.append("templateId", templateId);
      if (file) form.append("file", file);
      const response = await fetch("/api/prints/daily/image", { method: "POST", body: form });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Request failed");
      setImages((current) => ({ ...current, [id]: true }));
      setStamp(Date.now());
      toast.success(mode === "clean" ? "Cleaned the desk image" : "Replaced the desk image");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onDelete(id: string, title: string) {
    const ok = window.confirm(
      `Delete the desk copy of ${title}? Printify, Etsy, and Shopify products stay as they are.`,
    );
    if (!ok) return;
    setBusy("delete");
    try {
      await api("/api/prints/daily", { method: "POST", body: JSON.stringify({ action: "delete", id }) });
      setImages((current) => ({ ...current, [id]: false }));
      setSavedPrompts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setDrafts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setSaved((current) => current.filter((name) => name !== `${id}.json`));
      await refreshDesk();
      toast.success("Deleted that design from this desk");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4 p-4">
          <div>
            <p className="font-medium">Daily batch · {label}</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {visible.length} designs
              {template ? ` apply onto ${template.name}` : " on blanks the shop already sells"}. No words stays off
              until you turn Words on and pick a line. Add a product image for the template, then edit that image
              from a description. Make product mockup places one desk design on that product image and saves a
              PNG on this desk. Glance each print and mark the good ones clean before Submit. Push, Clear, and
              the mockup stay on this desk. Clear removes old desk copies and their images, including copies stored in a
              subfolder. Catalog files stay. Submit sends only clean designs to Printify as new unpublished
              products. It does not publish the existing catalog. Etsy and Shopify stay as they are.
            </p>
          </div>
          <div>
            <Label htmlFor="printify-template">Printify product template</Label>
            <select
              id="printify-template"
              value={templateId}
              onChange={(event) => {
                setTemplateId(event.target.value);
                resetReview();
              }}
              className="mt-1 h-9 w-full max-w-md rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="">Each design on its own blank</option>
              {designTemplates.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.product}
                </option>
              ))}
            </select>
            <p role="status" className="mt-2 text-sm" data-printify-template-notice>
              {templateNotice}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{CODED_BLANK_LIMIT_NOTE}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1 text-sm">
                Add product image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={Boolean(busy)}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void onUploadTemplate(file);
                    event.target.value = "";
                  }}
                />
              </Label>
            </div>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              {template
                ? `All ${prepared.length} designs use ${template.name}. That product stays as it is. The product image is a desk copy.`
                : "Each design keeps its own blank until you pick one. Add a product image for this choice. It stays on this desk."}
            </p>
            {templateImage ? (
              <ProductArt
                id={`template-product-${templateKey}-${stamp}`}
                title={template ? `${template.name} product image` : "Product image"}
                imageUrl={`/api/prints/daily/template-image?id=${encodeURIComponent(templateKey)}&v=${stamp}`}
                kind="print"
                fit="contain"
                className="aspect-square max-w-sm rounded-lg"
              />
            ) : (
              <p className="text-xs text-muted-foreground">No product image for this template yet.</p>
            )}
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="font-medium">AI edit image</p>
              <p className="text-xs leading-5 text-muted-foreground">
                Type a description and change it until it says what you want. Edit image uses that description on the
                product image above. It stays on this desk. Glance and mark a design clean before Submit. No words
                stays on until you turn Words on.
              </p>
              <Textarea
                aria-label="Description for the image edit"
                value={editDescription}
                rows={3}
                placeholder="Describe the edit. You can change this before editing the image."
                onChange={(event) => setEditDescription(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(busy) || !editDescription.trim() || !templateImage}
                onClick={() => void onEditImage()}
              >
                Edit image
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {DAILY_THEMES.map((theme) => {
              const on = themes.includes(theme);
              return (
                <Button
                  key={theme}
                  type="button"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  onClick={() => toggleTheme(theme)}
                >
                  {DAILY_THEME_META[theme].label}
                </Button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={mode === "none" ? "default" : "outline"}
              aria-pressed={mode === "none"}
              onClick={() => setLetteringMode("none")}
            >
              No words
            </Button>
            <Button
              type="button"
              variant={mode === "words" ? "default" : "outline"}
              aria-pressed={mode === "words"}
              onClick={() => setLetteringMode("words")}
            >
              Words
            </Button>
          </div>
          {mode === "words" ? (
            <div className="space-y-3">
              {DAILY_THEMES.filter((theme) => themes.includes(theme)).map((theme) => (
                <div key={theme}>
                  <p className="text-sm font-medium">{DAILY_THEME_META[theme].label}</p>
                  <p className="text-[11px] text-muted-foreground">{DAILY_THEME_META[theme].note}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {DAILY_WORD_OPTIONS[theme].map((option) => {
                      const selected = phrases[theme] === option.line;
                      return (
                        <Button
                          key={option.id}
                          type="button"
                          size="sm"
                          variant={selected ? "default" : "outline"}
                          aria-pressed={selected}
                          onClick={() => pickLine(theme, option.line)}
                        >
                          {option.line}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Seasonal lettering stays off.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => void onPush()} disabled={Boolean(busy) || clean.length === 0}>
              Push {clean.length} clean
            </Button>
            <Button type="button" onClick={() => void onSubmit()} disabled={Boolean(busy) || clean.length === 0}>
              Submit {clean.length} clean to Printify
            </Button>
            <Button type="button" variant="outline" onClick={() => void onClear()} disabled={Boolean(busy)}>
              Clear old desk designs
            </Button>
            <p className="text-xs text-muted-foreground">
              {withWords} with words · {visible.length - withWords} with no words · {deskCount} on this desk
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div>
            <p className="font-medium">Collar print · Fernora brand logo</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Every heavy cotton tee in this batch uses this collar print. It is the live neck file,{" "}
              {FERNORA_COLLAR_PRINT.width}×{FERNORA_COLLAR_PRINT.height}, the Fernora wordmark.
            </p>
          </div>
          <a className="text-sm underline" href={FERNORA_COLLAR_PRINT.file} download={FERNORA_COLLAR_PRINT.fileName}>
            Download collar print
          </a>
          <ProductArt
            id="daily-collar"
            title="Fernora brand logo collar print"
            imageUrl={FERNORA_COLLAR_PRINT.file}
            kind="print"
            fit="contain"
            className="aspect-square max-w-sm rounded-lg bg-white"
          />
        </CardContent>
      </Card>

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">Turn on Christmas, New Year, summer, or nature.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((design) => {
            const mark = reviews[design.id] || { glanced: false, clean: false };
            const prompt = promptText(design.id, design.prompt);
            const onDesk = saved.includes(`${design.id}.json`) || Boolean(images[design.id]);
            return (
              <Card key={design.id}>
                <CardContent className="space-y-3 p-4">
                  <div>
                    <p className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">
                      Shop blank · {design.product}
                    </p>
                    <ProductArt
                      id={`${design.id}-blank`}
                      title={`${design.blankName} blank`}
                      imageUrl={design.mockup}
                      kind="mockup"
                      fit="contain"
                      className="aspect-[4/3] w-full rounded-lg"
                    />
                  </div>
                  {images[design.id] ? (
                    <div>
                      <p className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Desk image</p>
                      <ProductArt
                        id={`${design.id}-desk-${stamp}`}
                        title={`${design.title} desk image`}
                        imageUrl={`/api/prints/daily/image?id=${encodeURIComponent(design.id)}&v=${stamp}`}
                        kind="print"
                        fit="contain"
                        className="aspect-square w-full rounded-lg"
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No desk image yet. Replace or clean one before submitting.</p>
                  )}
                  {mockups[design.id] ? (
                    <div>
                      <p className="mb-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">Product mockup</p>
                      <ProductArt
                        id={`${design.id}-mockup-${templateKey}-${stamp}`}
                        title={`${design.title} product mockup`}
                        imageUrl={`/api/prints/daily/mockup?id=${encodeURIComponent(design.id)}&templateId=${encodeURIComponent(templateKey)}&v=${stamp}`}
                        kind="mockup"
                        fit="contain"
                        className="aspect-square w-full rounded-lg"
                      />
                    </div>
                  ) : null}
                  <div>
                    <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                      {design.themeLabel} · {design.blankName}
                    </p>
                    <p className="font-medium">{design.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {design.placement} · {design.size}
                      {design.lettering ? ` · Line: ${design.phrase}` : " · No seasonal lettering"}
                    </p>
                  </div>
                  <Textarea
                    aria-label={`Prompt for ${design.title}`}
                    value={prompt}
                    rows={4}
                    onChange={(event) => setDrafts((current) => ({ ...current, [design.id]: event.target.value }))}
                  />
                  {design.collar ? (
                    <div className="flex items-center gap-3">
                      <ProductArt
                        id={`${design.id}-collar`}
                        title="Fernora collar print"
                        imageUrl={design.collar.file}
                        kind="print"
                        fit="contain"
                        className="size-16 rounded-md bg-white"
                      />
                      <p className="text-xs leading-5 text-muted-foreground">
                        Collar print · {design.collar.label} · {design.collar.width}×{design.collar.height}
                      </p>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={Boolean(busy)}
                      onClick={() => void onSavePrompt(design.id, prompt)}
                    >
                      Save prompt
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard.writeText(prompt).then(
                          () => toast.success("Prompt copied"),
                          () => toast.error("Could not copy the prompt"),
                        );
                      }}
                    >
                      <Copy className="size-4" />
                      Copy prompt
                    </Button>
                    <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1 text-sm">
                      Replace image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={Boolean(busy)}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void sendImage(design.id, "replace", file);
                          event.target.value = "";
                        }}
                      />
                    </Label>
                    <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1 text-sm">
                      Replace and clean
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={Boolean(busy)}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void sendImage(design.id, "clean", file);
                          event.target.value = "";
                        }}
                      />
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={Boolean(busy) || !images[design.id]}
                      onClick={() => void sendImage(design.id, "clean")}
                    >
                      Clean image
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={Boolean(busy) || !images[design.id] || !templateImage}
                      onClick={() => void onMockup(design.id)}
                    >
                      Make product mockup
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={Boolean(busy) || !onDesk}
                      onClick={() => void onDelete(design.id, design.title)}
                    >
                      Delete from desk
                    </Button>
                    <Button
                      type="button"
                      variant={mark.glanced ? "secondary" : "outline"}
                      aria-pressed={mark.glanced}
                      onClick={() => setReviews((current) => markGlanced(current, design.id, !mark.glanced))}
                    >
                      {mark.glanced ? <Check className="size-4" /> : null}
                      {mark.glanced ? "Glanced" : "Glance"}
                    </Button>
                    <Button
                      type="button"
                      variant={mark.clean ? "default" : "outline"}
                      aria-pressed={mark.clean}
                      disabled={!mark.glanced}
                      onClick={() => setReviews((current) => markClean(current, design.id, !mark.clean))}
                    >
                      {mark.clean ? "Clean" : "Mark clean"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
