"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import {
  FERNORA_COLLAR_PRINT,
  SOLD_PRINTIFY_TEMPLATES,
  designsToSave,
  markClean,
  markGlanced,
  type ReviewMark,
} from "@/lib/daily-batch";
import {
  MISSING_IMAGE_KEY,
  PRINT_ROW_THEMES,
  PRINT_ROW_THEME_META,
  blankColorSwatches,
  blankNotice,
  printRowDesigns,
  type PrintRowTheme,
} from "@/lib/print-row-designs";

type DeskStatus = {
  images: Record<string, boolean>;
  mockups: Record<string, boolean>;
  productImages: Record<string, boolean>;
};

const emptyDesk: DeskStatus = {
  images: {},
  mockups: {},
  productImages: {},
};

export function PrintsClient({ pollinationsKeySet }: { pollinationsKeySet: boolean }) {
  const [blankId, setBlankId] = useState("live_tee_bloom");
  const [theme, setTheme] = useState<PrintRowTheme>("festive");
  const [colorUid, setColorUid] = useState("white");
  const [desk, setDesk] = useState<DeskStatus>(emptyDesk);
  const [key, setKey] = useState("");
  const [keySet, setKeySet] = useState(pollinationsKeySet);
  const [reviews, setReviews] = useState<Record<string, ReviewMark>>({});
  const [reviewOpen, setReviewOpen] = useState(false);
  const [editFor, setEditFor] = useState<string | null>(null);
  const [editText, setEditText] = useState<Record<string, string>>({});
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [stamp, setStamp] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  const blank = SOLD_PRINTIFY_TEMPLATES.find((row) => row.id === blankId) || SOLD_PRINTIFY_TEMPLATES[0];
  const designs = useMemo(() => printRowDesigns(theme, blank.id), [theme, blank.id]);
  const colors = useMemo(() => blankColorSwatches(blank.id), [blank.id]);
  const color = colors.find((row) => row.uid === colorUid) || colors[0] || null;
  const clean = useMemo(() => designsToSave(designs, reviews), [designs, reviews]);
  const hasProduct = Boolean(desk.productImages[blank.id]);

  useEffect(() => {
    setColorUid(colors[0]?.uid || "");
  }, [blank.id, colors]);

  useEffect(() => {
    void api<DeskStatus & { pollinationsKeySet: boolean }>("/api/prints/row")
      .then((result) => {
        setDesk({
          images: result.images || {},
          mockups: result.mockups || {},
          productImages: result.productImages || {},
        });
        setKeySet(result.pollinationsKeySet);
      })
      .catch((error: Error) => setFormError(error.message));
  }, [stamp]);

  function picture(id: string, kind: "design" | "mockup") {
    const blankQuery = kind === "mockup" ? `&blankId=${encodeURIComponent(blank.id)}` : "";
    return `/api/prints/row/image?id=${encodeURIComponent(id)}&kind=${kind}${blankQuery}&v=${stamp}`;
  }

  async function onUpload(file: File) {
    setBusy("upload");
    setFormError(null);
    try {
      const form = new FormData();
      form.set("templateId", blank.id);
      form.set("file", file);
      const response = await fetch("/api/prints/daily/template-image", { method: "POST", body: form });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(json.error || "Upload failed");
      setDesk((current) => ({
        ...current,
        productImages: { ...current.productImages, [blank.id]: true },
      }));
      setStamp(Date.now());
      toast.success("Product image saved on this desk");
    } catch (error) {
      const message = (error as Error).message;
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function onGenerate(event: FormEvent) {
    event.preventDefault();
    setBusy("generate");
    setFormError(null);
    try {
      const result = await api<{ saved: string[] }>("/api/prints/row", {
        method: "POST",
        body: JSON.stringify({
          action: "generate",
          theme,
          blankId: blank.id,
          ...(key.trim() ? { pollinationsApiKey: key.trim() } : {}),
        }),
      });
      const ready = Object.fromEntries(result.saved.map((id) => [id, true]));
      setDesk((current) => ({
        ...current,
        images: { ...current.images, ...ready },
        mockups: { ...current.mockups, ...ready },
      }));
      if (key.trim()) setKeySet(true);
      setStamp(Date.now());
      toast.success("16 designs saved on this desk");
    } catch (error) {
      const message = (error as Error).message;
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function onEdit(id: string) {
    const prompt = (editText[id] || "").trim();
    setBusy("edit");
    setFormError(null);
    try {
      const result = await api<{ kind: "design" | "mockup" }>("/api/prints/row", {
        method: "POST",
        body: JSON.stringify({
          action: "edit",
          id,
          theme,
          blankId: blank.id,
          prompt,
          ...(key.trim() ? { pollinationsApiKey: key.trim() } : {}),
        }),
      });
      setDesk((current) => ({
        ...current,
        images: result.kind === "design" ? { ...current.images, [id]: true } : current.images,
        mockups: { ...current.mockups, [id]: true },
      }));
      if (key.trim()) setKeySet(true);
      setStamp(Date.now());
      toast.success(result.kind === "mockup" ? "Mockup saved on this desk" : "Design updated on this desk");
    } catch (error) {
      const message = (error as Error).message;
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function onSaveKey() {
    setBusy("key");
    try {
      await api("/api/prints/generate", { method: "PUT", body: JSON.stringify({ pollinationsApiKey: key }) });
      setKey("");
      setKeySet(true);
      toast.success("Pollinations key saved on this desk");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onSubmit() {
    if (!clean.length) return;
    setBusy("submit");
    setFormError(null);
    try {
      const result = await api<{ created: string[]; left: string[] }>("/api/prints/row", {
        method: "POST",
        body: JSON.stringify({ action: "submit", theme, blankId: blank.id, reviews }),
      });
      const made = result.created?.length || 0;
      const left = result.left?.length || 0;
      toast.success(
        made
          ? `Created ${made} unpublished Desk product${made === 1 ? "" : "s"}`
          : `Left ${left} unpublished Desk product${left === 1 ? "" : "s"} as they were`,
      );
    } catch (error) {
      const message = (error as Error).message;
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  function openZoom(id: string) {
    setZoomScale(1);
    setZoomId(id);
  }

  const zoom = designs.find((row) => row.id === zoomId) || null;
  const zoomKind = zoom && desk.mockups[zoom.id] ? "mockup" : "design";

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Pressroom</p>
        <h1 className="font-heading text-4xl">Prints</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Upload a product image, pick festive, nature, or wildlife, and generate 16 designs. They
          stay on this desk. Nothing is published from this form.
        </p>
      </div>

      <form onSubmit={(event) => void onGenerate(event)} className="space-y-4 rounded-xl border border-border bg-card p-4">
        {keySet ? null : <p className="text-sm">{MISSING_IMAGE_KEY}</p>}
        {formError ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div>
            <Label htmlFor="pollinations-key">Pollinations key</Label>
            <Input
              id="pollinations-key"
              type="password"
              value={key}
              autoComplete="off"
              placeholder={keySet ? "Saved on this desk" : "Paste a Pollinations key"}
              onChange={(event) => setKey(event.target.value)}
            />
          </div>
          <Button type="button" variant="outline" onClick={() => void onSaveKey()} disabled={busy !== null || !key.trim()}>
            {busy === "key" ? <Loader2 className="animate-spin" /> : null}
            Save key
          </Button>
        </div>

        <div>
          <Label htmlFor="blank">Blank</Label>
          <select
            id="blank"
            value={blank.id}
            onChange={(event) => setBlankId(event.target.value)}
            className="mt-1 h-9 w-full max-w-md rounded-md border border-border bg-background px-2 text-sm"
          >
            {SOLD_PRINTIFY_TEMPLATES.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name} · {row.product}
              </option>
            ))}
          </select>
          <p role="status" className="mt-2 text-sm">
            {blankNotice(blank)}
          </p>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Theme</legend>
          <div role="radiogroup" aria-label="Theme" className="mt-2 flex flex-wrap gap-2">
            {PRINT_ROW_THEMES.map((item) => (
              <label
                key={item}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                  item === theme ? "border-foreground bg-background" : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name="theme"
                  value={item}
                  checked={item === theme}
                  onChange={() => setTheme(item)}
                />
                {PRINT_ROW_THEME_META[item].label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{PRINT_ROW_THEME_META[theme].note}</p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
            Upload a product image
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              disabled={busy !== null}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onUpload(file);
                event.target.value = "";
              }}
            />
          </Label>
          <p className="text-xs text-muted-foreground">Desk copy only. The shop catalog is left as it is.</p>
        </div>
        {hasProduct ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/prints/daily/template-image?id=${encodeURIComponent(blank.id)}&v=${stamp}`}
            alt={`${blank.name} product image`}
            className="aspect-square w-full max-w-xs rounded-lg border border-border object-contain"
          />
        ) : (
          <p className="text-sm text-muted-foreground">The product image for this blank is not on the desk yet.</p>
        )}

        <div>
          <p className="text-sm font-medium">Colours</p>
          {colors.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Product colours">
              {colors.map((swatch) => (
                <button
                  key={swatch.uid}
                  type="button"
                  aria-label={swatch.name}
                  aria-pressed={color?.uid === swatch.uid}
                  title={swatch.name}
                  onClick={() => setColorUid(swatch.uid)}
                  className={`size-8 rounded-full border border-black/15 ${
                    color?.uid === swatch.uid ? "ring-2 ring-foreground ring-offset-2" : ""
                  }`}
                  style={{ background: swatch.hex }}
                />
              ))}
              {color ? <span className="text-sm">{color.name}</span> : null}
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">This blank has no extra colours on the desk.</p>
          )}
        </div>

        {blank.collar ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={FERNORA_COLLAR_PRINT.file}
              alt="Fernora collar logo"
              className="size-16 rounded-md border border-border bg-white object-contain"
            />
            <p className="text-sm leading-5 text-muted-foreground">
              Fernora collar logo stays on this tee. {FERNORA_COLLAR_PRINT.width}×{FERNORA_COLLAR_PRINT.height}.
              It is not drawn into the front design.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy !== null}>
            {busy === "generate" ? <Loader2 className="animate-spin" /> : null}
            Generate
          </Button>
          <p className="max-w-xl text-xs leading-5 text-muted-foreground">
            Generate asks Pollinations for 16 designs. Sharp only resizes each one, composites it onto
            this product image, and saves the PNGs on this desk. It does not draw the artwork.
          </p>
        </div>
      </form>

      <div className="min-w-0 space-y-2">
        <p className="text-sm text-muted-foreground">Scroll sideways for all 16.</p>
        <div
          data-print-row
          role="region"
          aria-label="16 designs"
          tabIndex={0}
          className="flex w-full min-w-0 gap-3 overflow-x-auto pb-3"
        >
          {designs.map((design) => {
            const shown = desk.mockups[design.id] ? "mockup" : "design";
            const ready = shown === "mockup" ? true : Boolean(desk.images[design.id]);
            return (
              <article key={design.id} className="w-56 shrink-0 space-y-2 rounded-xl border border-border bg-card p-3">
                <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  {design.themeLabel} · {shown === "mockup" ? "Mockup" : "Design"}
                </p>
                <p className="font-medium leading-5">{design.title}</p>
                {ready ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={picture(design.id, shown)}
                    alt={design.title}
                    className="aspect-square w-full rounded-md border border-border object-contain"
                  />
                ) : (
                  <div className="flex aspect-square items-end rounded-md border border-dashed border-border p-2">
                    <p className="text-xs text-muted-foreground">{design.subject}</p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={!ready} onClick={() => openZoom(design.id)}>
                    Zoom
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-expanded={editFor === design.id}
                    onClick={() => setEditFor((current) => (current === design.id ? null : design.id))}
                  >
                    Edit AI image
                  </Button>
                </div>
                {editFor === design.id ? (
                  <div className="space-y-2">
                    <Textarea
                      aria-label={`Edit prompt for ${design.title}`}
                      rows={3}
                      value={editText[design.id] || ""}
                      placeholder="Describe the change, or ask to add a mockup."
                      onChange={(event) =>
                        setEditText((current) => ({ ...current, [design.id]: event.target.value }))
                      }
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy !== null || !(editText[design.id] || "").trim()}
                      onClick={() => void onEdit(design.id)}
                    >
                      {busy === "edit" ? <Loader2 className="animate-spin" /> : null}
                      Apply
                    </Button>
                  </div>
                ) : null}
                {design.collar ? (
                  <p className="text-[11px] leading-4 text-muted-foreground">Fernora collar logo on this tee.</p>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <Button
          type="button"
          variant="outline"
          aria-expanded={reviewOpen}
          onClick={() => setReviewOpen((open) => !open)}
        >
          Review and submit
        </Button>
        {reviewOpen ? (
          <div className="space-y-3 rounded-xl border border-border p-4">
            <p className="text-sm leading-6 text-muted-foreground">
              Submit sends only designs you glanced and marked clean. Each one is a new unpublished
              product titled Desk · . It does not publish, and it does not change Etsy or Shopify.
            </p>
            <ul className="space-y-2">
              {designs.map((design) => {
                const mark = reviews[design.id] || { glanced: false, clean: false };
                return (
                  <li key={design.id} className="flex flex-col gap-2 border-b border-border/60 pb-2 sm:flex-row sm:items-center">
                    <span className="text-sm sm:min-w-40 sm:flex-1">{design.title}</span>
                    <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={mark.glanced ? "secondary" : "outline"}
                      aria-pressed={mark.glanced}
                      onClick={() => setReviews((current) => markGlanced(current, design.id, !mark.glanced))}
                    >
                      {mark.glanced ? "Glanced" : "Glance"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={mark.clean ? "default" : "outline"}
                      aria-pressed={mark.clean}
                      disabled={!mark.glanced}
                      onClick={() => setReviews((current) => markClean(current, design.id, !mark.clean))}
                    >
                      {mark.clean ? "Clean" : "Mark clean"}
                    </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button type="button" onClick={() => void onSubmit()} disabled={busy !== null || clean.length === 0}>
              {busy === "submit" ? <Loader2 className="animate-spin" /> : null}
              Submit {clean.length} clean to Printify
            </Button>
          </div>
        ) : null}
      </div>

      <Dialog
        open={zoom !== null}
        onOpenChange={(open) => {
          if (!open) setZoomId(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-3xl">
          <DialogTitle>{zoom ? zoom.title : "Design"}</DialogTitle>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setZoomScale((scale) => Math.max(1, Number((scale - 0.5).toFixed(1))))}>
              <ZoomOut />
              Zoom out
            </Button>
            <Button type="button" variant="outline" onClick={() => setZoomScale((scale) => Math.min(3, Number((scale + 0.5).toFixed(1))))}>
              <ZoomIn />
              Zoom in
            </Button>
          </div>
          {zoom && (desk.images[zoom.id] || desk.mockups[zoom.id]) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={picture(zoom.id, zoomKind)}
              alt={zoom.title}
              className="mx-auto max-w-full origin-top rounded-md border border-border object-contain"
              style={{ transform: `scale(${zoomScale})` }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
