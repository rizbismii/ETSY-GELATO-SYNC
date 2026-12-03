"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProductArt } from "@/components/product-art";
import { api } from "@/lib/api";
import { isLocalCatalogProductPhoto, productMockupHoldReason } from "@/lib/product-mockup-plan";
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

function DeskFileButton({
  label,
  disabled,
  onFile,
}: {
  label: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <Label className="inline-flex h-6 cursor-pointer items-center rounded-md border border-border bg-background px-2 text-xs font-medium hover:bg-muted">
      {label}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
    </Label>
  );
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
  const [editOpen, setEditOpen] = useState(false);
  const [promptId, setPromptId] = useState<string | null>(null);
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
    setTemplateImage(false);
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
          ? `Cleared ${result.removed.length} old desk design file${result.removed.length === 1 ? "" : "s"}. Today's batch stays.`
          : "No old desk designs to clear. Today's batch stays.",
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
    <div id="daily-batch" className="space-y-3">
      <div className="sticky top-[53px] z-30 space-y-1.5 border-b border-border/80 bg-background/95 py-2 backdrop-blur md:top-0 md:rounded-lg md:border md:px-3">
        <p className="text-sm font-medium">Daily batch · {label}</p>
        <div className="flex flex-wrap gap-1.5">
          {DAILY_THEMES.map((theme) => {
            const on = themes.includes(theme);
            return (
              <Button
                key={theme}
                type="button"
                size="sm"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                onClick={() => toggleTheme(theme)}
              >
                {DAILY_THEME_META[theme].label}
              </Button>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant={mode === "none" ? "default" : "outline"}
            aria-pressed={mode === "none"}
            onClick={() => setLetteringMode("none")}
          >
            No words
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "words" ? "default" : "outline"}
            aria-pressed={mode === "words"}
            onClick={() => setLetteringMode("words")}
          >
            Words
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" onClick={() => void onPush()} disabled={Boolean(busy) || clean.length === 0}>
            Push {clean.length} clean
          </Button>
          <Button type="button" size="sm" onClick={() => void onSubmit()} disabled={Boolean(busy) || clean.length === 0}>
            Submit {clean.length} clean to Printify
          </Button>
          <Button type="button" size="sm" variant="destructive" onClick={() => void onClear()} disabled={Boolean(busy)}>
            Clear old desk designs
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {visible.length} designs · {withWords} with words · {visible.length - withWords} with no words · {deskCount} on
        this desk. Today&apos;s batch stays. Catalog, Printify, Etsy, and Shopify stay.
      </p>

      {mode === "words" ? (
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          {DAILY_THEMES.filter((theme) => themes.includes(theme)).map((theme) => (
            <div key={theme}>
              <p className="text-sm font-medium">{DAILY_THEME_META[theme].label}</p>
              <p className="text-[11px] text-muted-foreground">{DAILY_THEME_META[theme].note}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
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

      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:min-w-0 sm:flex-1">
            <Label htmlFor="printify-template">Printify product template</Label>
            <select
              id="printify-template"
              value={templateId}
              onChange={(event) => {
                setTemplateId(event.target.value);
                resetReview();
              }}
              className="mt-1 h-8 w-full max-w-md rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="">Each design on its own blank</option>
              {designTemplates.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.product}
                </option>
              ))}
            </select>
          </div>
          <DeskFileButton label="Add product image" disabled={Boolean(busy)} onFile={(file) => void onUploadTemplate(file)} />
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={editOpen}
            onClick={() => setEditOpen((open) => !open)}
          >
            AI edit image
            <ChevronDown className={`size-3 transition-transform ${editOpen ? "rotate-180" : ""}`} />
          </Button>
        </div>
        <p role="status" className="text-sm" data-printify-template-notice>
          {templateNotice}
        </p>
        <p className="text-[11px] leading-5 text-muted-foreground">{CODED_BLANK_LIMIT_NOTE}</p>
        <div className="flex flex-wrap items-center gap-3">
          {templateImage ? (
            <ProductArt
              id={`template-product-${templateKey}-${stamp}`}
              title={template ? `${template.name} product image` : "Product image"}
              imageUrl={`/api/prints/daily/template-image?id=${encodeURIComponent(templateKey)}&v=${stamp}`}
              kind="print"
              fit="contain"
              className="size-16 rounded-md"
            />
          ) : (
            <p className="max-w-md text-xs text-muted-foreground">
              {template
                ? `All ${prepared.length} designs use ${template.name}. A catalog product photo still works for Make product mockup. Add a product image to keep a desk copy.`
                : "Each design keeps its catalog product photo until you add one. That copy stays on this desk."}
            </p>
          )}
          <div className="flex items-center gap-2">
            <ProductArt
              id="daily-collar"
              title="Fernora brand logo collar print"
              imageUrl={FERNORA_COLLAR_PRINT.file}
              kind="print"
              fit="contain"
              className="size-12 rounded-md bg-white"
            />
            <div>
              <p className="text-xs font-medium">Collar print · Fernora brand logo</p>
              <p className="text-[11px] text-muted-foreground">
                Heavy cotton tees use this {FERNORA_COLLAR_PRINT.width}×{FERNORA_COLLAR_PRINT.height} wordmark.
              </p>
              <a className="text-xs underline" href={FERNORA_COLLAR_PRINT.file} download={FERNORA_COLLAR_PRINT.fileName}>
                Download collar print
              </a>
            </div>
          </div>
        </div>
        {editOpen ? (
          <div className="space-y-2">
            <p className="text-xs leading-5 text-muted-foreground">
              Edit image uses this description on the desk product image. It stays on this desk. No words stays on until
              you turn Words on.
            </p>
            {templateImage ? null : <p className="text-xs text-foreground">Add a product image first</p>}
            <Textarea
              aria-label="Description for the image edit"
              value={editDescription}
              rows={2}
              placeholder="Describe the edit. You can change this before editing the image."
              onChange={(event) => setEditDescription(event.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={Boolean(busy) || !editDescription.trim() || !templateImage}
              onClick={() => void onEditImage()}
            >
              Edit image
            </Button>
          </div>
        ) : null}
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer text-foreground">How this batch works</summary>
          <p className="mt-1 leading-5">
            {visible.length} designs
            {template ? ` apply onto ${template.name}` : " on blanks the shop already sells"}. No words stays off until
            you turn Words on and pick a line. Make product mockup places one desk design on the template product image
            and saves a PNG on this desk. Glance each print and mark the good ones clean before Submit. Push, Clear, and
            the mockup stay on this desk. Clear removes old desk copies and their images, including copies stored in a
            subfolder. Today&apos;s batch stays. Catalog files stay. Submit sends only clean designs to Printify as new
            unpublished products. It does not publish the existing catalog. Etsy and Shopify stay as they are.
          </p>
        </details>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">Turn on Christmas, New Year, summer, or nature.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 lg:grid-cols-3">
          {visible.map((design) => {
            const mark = reviews[design.id] || { glanced: false, clean: false };
            const prompt = promptText(design.id, design.prompt);
            const onDesk = saved.includes(`${design.id}.json`) || Boolean(images[design.id]);
            const editing = promptId === design.id;
            const hasDesignImage = Boolean(images[design.id]);
            const hold = productMockupHoldReason({
              hasDesignImage,
              hasTemplateProductImage: templateImage || isLocalCatalogProductPhoto(design.mockup),
            });
            const mockupUrl = mockups[design.id]
              ? `/api/prints/daily/mockup?id=${encodeURIComponent(design.id)}&templateId=${encodeURIComponent(templateKey)}&v=${stamp}`
              : "";
            const deskUrl = hasDesignImage
              ? `/api/prints/daily/image?id=${encodeURIComponent(design.id)}&v=${stamp}`
              : "";
            const primaryUrl = mockupUrl || deskUrl || design.mockup;
            const primaryKind = deskUrl && !mockupUrl ? "print" : "mockup";
            const primaryLabel = mockupUrl ? "Product mockup" : deskUrl ? "Desk image" : "Catalog product photo";
            return (
              <Card key={design.id} size="sm" className="overflow-visible gap-0 py-0">
                <div className="relative">
                  <ProductArt
                    id={`${design.id}-primary-${templateKey}-${stamp}`}
                    title={
                      mockupUrl
                        ? `${design.title} product mockup`
                        : deskUrl
                          ? `${design.title} desk image`
                          : `${design.blankName} blank`
                    }
                    imageUrl={primaryUrl}
                    kind={primaryKind}
                    fit="contain"
                    className="aspect-[4/3] w-full rounded-none"
                  />
                  <p className="absolute top-1.5 right-1.5 rounded bg-background/90 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {primaryLabel}
                  </p>
                  {design.collar ? (
                    <ProductArt
                      id={`${design.id}-collar`}
                      title="Fernora collar print"
                      imageUrl={design.collar.file}
                      kind="print"
                      fit="contain"
                      className="absolute bottom-1.5 left-1.5 size-8 rounded-md bg-white ring-1 ring-border"
                    />
                  ) : null}
                </div>
                <CardContent className="space-y-2 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{design.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {design.themeLabel} · {design.blankName} · {design.product}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {design.placement} · {design.size}
                        {design.lettering ? ` · ${design.phrase}` : " · No seasonal lettering"}
                        {design.collar ? ` · Collar ${design.collar.label}` : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant={editing ? "secondary" : "outline"}
                      aria-expanded={editing}
                      onClick={() => setPromptId(editing ? null : design.id)}
                    >
                      Edit prompt
                    </Button>
                  </div>
                  {hold ? (
                    <p className="text-xs text-foreground" data-mockup-reason={hold}>
                      {hold}
                    </p>
                  ) : null}
                  {!hasDesignImage && !mockupUrl ? (
                    <p className="text-[11px] text-muted-foreground">No desk image yet. Replace or clean one before submitting.</p>
                  ) : null}
                  {editing ? (
                    <div className="space-y-1.5">
                      <Textarea
                        aria-label={`Prompt for ${design.title}`}
                        value={prompt}
                        rows={3}
                        onChange={(event) => setDrafts((current) => ({ ...current, [design.id]: event.target.value }))}
                      />
                      <div className="flex flex-wrap gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={Boolean(busy)}
                          onClick={() => void onSavePrompt(design.id, prompt)}
                        >
                          Save prompt
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            void navigator.clipboard.writeText(prompt).then(
                              () => toast.success("Prompt copied"),
                              () => toast.error("Could not copy the prompt"),
                            );
                          }}
                        >
                          <Copy className="size-3" />
                          Copy prompt
                        </Button>
                      </div>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant={mark.glanced ? "secondary" : "outline"}
                      aria-pressed={mark.glanced}
                      onClick={() => setReviews((current) => markGlanced(current, design.id, !mark.glanced))}
                    >
                      {mark.glanced ? <Check className="size-3" /> : null}
                      {mark.glanced ? "Glanced" : "Glance"}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant={mark.clean ? "default" : "outline"}
                      aria-pressed={mark.clean}
                      disabled={!mark.glanced}
                      onClick={() => setReviews((current) => markClean(current, design.id, !mark.clean))}
                    >
                      {mark.clean ? "Clean" : "Mark clean"}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={Boolean(busy) || hold !== null}
                      title={hold || "Make product mockup"}
                      onClick={() => void onMockup(design.id)}
                    >
                      Make product mockup
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      disabled={Boolean(busy) || !onDesk}
                      onClick={() => void onDelete(design.id, design.title)}
                    >
                      Delete from desk
                    </Button>
                  </div>
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted-foreground">Replace or clean</summary>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <DeskFileButton
                        label="Replace image"
                        disabled={Boolean(busy)}
                        onFile={(file) => void sendImage(design.id, "replace", file)}
                      />
                      <DeskFileButton
                        label="Replace and clean"
                        disabled={Boolean(busy)}
                        onFile={(file) => void sendImage(design.id, "clean", file)}
                      />
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={Boolean(busy) || !hasDesignImage}
                        onClick={() => void sendImage(design.id, "clean")}
                      >
                        Clean image
                      </Button>
                    </div>
                  </details>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
