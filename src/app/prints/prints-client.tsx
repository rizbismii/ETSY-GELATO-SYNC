"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { FERNORA_COLLAR_PRINT } from "@/lib/daily-batch";
import {
  CLEAN_PRODUCT_PHOTO_NOTE,
  MISSING_IMAGE_KEY,
  PRINT_ROW_SEASONS,
  PRINT_ROW_THEME_META,
  blankColorSwatches,
  blankNotice,
  printRowDesigns,
  type PrintRowBlank,
  type PrintRowTheme,
  type PrintRowWords,
} from "@/lib/print-row-designs";

type DeskProduct = PrintRowBlank & { blueprintId: number };

type CatalogHit = {
  blueprintId: number;
  title: string;
  brand: string;
  model: string;
};

type Quote = {
  description?: string;
  printingLabel?: string | null;
  shippingLabel?: string | null;
  note?: string | null;
};

type DeskStatus = {
  images: Record<string, boolean>;
  mockups: Record<string, boolean>;
  productImages: Record<string, boolean>;
  videos: Record<string, "mp4" | "frames">;
  product?: DeskProduct | null;
  catalogPage?: boolean;
};

const emptyDesk: DeskStatus = {
  images: {},
  mockups: {},
  productImages: {},
  videos: {},
};

const MISSING_FFMPEG_NOTE = "ffmpeg is not on this machine, so there is no video file to download.";

function VideoDownload({ id }: { id: string }) {
  return (
    <Button
      nativeButton={false}
      size="sm"
      variant="outline"
      render={
        <a href={`/api/prints/row/video?id=${encodeURIComponent(id)}&download=1`} download={`${id}.mp4`} />
      }
    >
      Download
    </Button>
  );
}

function FrameSequence({ src, alt }: { src: string; alt: string }) {
  const [frames, setFrames] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let timer = 0;
    let stop = false;
    void fetch(src)
      .then((response) => {
        if (!response.ok) throw new Error("missing");
        return response.json() as Promise<{ fps?: number; frames?: string[] }>;
      })
      .then((body) => {
        if (stop) return;
        const next = Array.isArray(body.frames) ? body.frames.filter((item) => typeof item === "string") : [];
        setFrames(next);
        setIndex(0);
        if (next.length < 2) return;
        const fps = typeof body.fps === "number" && body.fps > 0 ? body.fps : 4;
        timer = window.setInterval(() => {
          setIndex((current) => (current + 1) % next.length);
        }, Math.round(1000 / fps));
      })
      .catch(() => {
        if (!stop) setFrames([]);
      });
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [src]);
  const frame = frames[index] || frames[0];
  if (!frame) return <p className="text-xs text-muted-foreground">The frame sequence is not ready.</p>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={alt}
      src={`data:image/jpeg;base64,${frame}`}
      className="aspect-[9/16] w-full rounded-md border border-border object-cover"
    />
  );
}

function catalogLabel(hit: CatalogHit) {
  const product = [hit.brand, hit.model].filter(Boolean).join(" ");
  return product ? `${hit.title} · ${product}` : hit.title;
}

export function PrintsClient({ pollinationsKeySet }: { pollinationsKeySet: boolean }) {
  const [blankId, setBlankId] = useState("");
  const [products, setProducts] = useState<DeskProduct[]>([]);
  const [theme, setTheme] = useState<PrintRowTheme>("christmas");
  const [words, setWords] = useState<PrintRowWords>("none");
  const [colorUid, setColorUid] = useState("white");
  const [desk, setDesk] = useState<DeskStatus>(emptyDesk);
  const [catalogPage, setCatalogPage] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CatalogHit[]>([]);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const [picked, setPicked] = useState<CatalogHit | null>(null);
  const [key, setKey] = useState("");
  const [keySet, setKeySet] = useState(pollinationsKeySet);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [editFor, setEditFor] = useState<string | null>(null);
  const [editText, setEditText] = useState<Record<string, string>>({});
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [stamp, setStamp] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [reelNote, setReelNote] = useState<Record<string, string>>({});
  const [clipFile, setClipFile] = useState<File | null>(null);
  const [clipPreview, setClipPreview] = useState<string | null>(null);
  const [clipPrompt, setClipPrompt] = useState("");
  const [clip, setClip] = useState<{ id: string; kind: "mp4" | "frames" } | null>(null);

  const blank = products.find((row) => row.id === blankId) || products[0] || null;
  const designs = useMemo(
    () => printRowDesigns(theme, blank?.id || "live_poster", { words, blank: blank || undefined }),
    [theme, blank, words],
  );
  const colors = useMemo(() => blankColorSwatches(blank?.id || ""), [blank?.id]);
  const color = colors.find((row) => row.uid === colorUid) || colors[0] || null;
  const chosen = designs.filter((design) => checked[design.id]);
  const hasProduct = Boolean(blank && desk.productImages[blank.id]);
  const pickedLabel = picked ? catalogLabel(picked) : "";

  useEffect(() => {
    setColorUid(colors[0]?.uid || "");
  }, [blank?.id, colors]);

  useEffect(() => {
    return () => {
      if (clipPreview) URL.revokeObjectURL(clipPreview);
    };
  }, [clipPreview]);

  function chooseClipFile(file: File | null) {
    setClipFile(file);
    setClipPreview(file ? URL.createObjectURL(file) : null);
  }

  useEffect(() => {
    void api<DeskStatus & { pollinationsKeySet: boolean }>("/api/prints/row")
      .then((result) => {
        setDesk({
          images: result.images || {},
          mockups: result.mockups || {},
          productImages: result.productImages || {},
          videos: result.videos || {},
        });
        setProducts(result.product ? [result.product] : []);
        setBlankId(result.product?.id || "");
        setCatalogPage(Boolean(result.catalogPage));
        setKeySet(result.pollinationsKeySet);
      })
      .catch((error: Error) => setFormError(error.message));
  }, [stamp]);

  useEffect(() => {
    if (!blank) {
      setQuote(null);
      return;
    }
    let cancel = false;
    void api<Quote>(`/api/prints/row/quote?id=${encodeURIComponent(blank.id)}`)
      .then((result) => {
        if (!cancel) setQuote(result);
      })
      .catch((error: Error) => {
        if (!cancel) setQuote({ note: error.message });
      });
    return () => {
      cancel = true;
    };
  }, [blank, stamp]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || q === pickedLabel) {
      setHits([]);
      if (q.length < 2) setSearchNote(null);
      return;
    }
    let cancel = false;
    const handle = setTimeout(() => {
      void api<{ products: CatalogHit[]; note: string | null }>(`/api/prints/row/catalog?q=${encodeURIComponent(q)}`)
        .then((result) => {
          if (cancel) return;
          setHits(result.products || []);
          setSearchNote(result.note);
        })
        .catch((error: Error) => {
          if (cancel) return;
          setHits([]);
          setSearchNote(error.message);
        });
    }, 250);
    return () => {
      cancel = true;
      clearTimeout(handle);
    };
  }, [query, pickedLabel]);

  function picture(id: string, kind: "design" | "mockup") {
    const blankQuery = kind === "mockup" && blank ? `&blankId=${encodeURIComponent(blank.id)}` : "";
    return `/api/prints/row/image?id=${encodeURIComponent(id)}&kind=${kind}${blankQuery}&v=${stamp}`;
  }

  async function onUpload(file: File) {
    if (!picked) {
      setFormError("Choose a Printify product, then add its image.");
      return;
    }
    setBusy("upload");
    setFormError(null);
    try {
      const form = new FormData();
      form.set("blueprintId", String(picked.blueprintId));
      form.set("title", picked.title);
      form.set("brand", picked.brand);
      form.set("model", picked.model);
      form.set("file", file);
      const response = await fetch("/api/prints/row/product", { method: "POST", body: form });
      const json = (await response.json()) as { error?: string; product?: DeskProduct; catalogPage?: boolean };
      if (!response.ok || !json.product) throw new Error(json.error || "Upload failed");
      setProducts([json.product]);
      setBlankId(json.product.id);
      setCatalogPage(Boolean(json.catalogPage));
      setDesk((current) => ({
        ...current,
        productImages: { [json.product!.id]: true },
      }));
      setQuery("");
      setPicked(null);
      setHits([]);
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
    if (!blank || !hasProduct) return;
    setBusy("generate");
    setFormError(null);
    try {
      const result = await api<{ saved: string[] }>("/api/prints/row", {
        method: "POST",
        body: JSON.stringify({
          action: "generate",
          theme,
          words,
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
    if (!blank) return;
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
    if (!chosen.length) return;
    if (!blank || !hasProduct) {
      setFormError("Upload a product image first");
      return;
    }
    setBusy("submit");
    setFormError(null);
    try {
      const result = await api<{ created: string[]; left: string[] }>("/api/prints/row", {
        method: "POST",
        body: JSON.stringify({
          action: "submit",
          theme,
          words,
          blankId: blank.id,
          checked: chosen.map((design) => design.id),
        }),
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

  function clipSrc(id: string) {
    return `/api/prints/row/video?id=${encodeURIComponent(id)}&v=${stamp}`;
  }

  async function onCardVideo(id: string) {
    if (!blank) return;
    setBusy(`video:${id}`);
    setFormError(null);
    try {
      const result = await api<{ id: string; kind: "mp4" | "frames" }>("/api/prints/row/video", {
        method: "POST",
        body: JSON.stringify({ designId: id, blankId: blank.id }),
      });
      setDesk((current) => ({ ...current, videos: { ...current.videos, [id]: result.kind } }));
      setStamp(Date.now());
      toast.success(result.kind === "frames" ? "Frame sequence saved on this desk" : "Mockup video saved on this desk");
    } catch (error) {
      const message = (error as Error).message;
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  async function onReels(id: string) {
    if (!blank) return;
    setBusy(`reels:${id}`);
    setReelNote((current) => ({ ...current, [id]: "" }));
    try {
      await api("/api/prints/row/reels", {
        method: "POST",
        body: JSON.stringify({ designId: id, blankId: blank.id }),
      });
      toast.success("Prepared this video for Facebook and Instagram reels");
    } catch (error) {
      setReelNote((current) => ({ ...current, [id]: (error as Error).message }));
    } finally {
      setBusy(null);
    }
  }

  async function onClipVideo(event: FormEvent) {
    event.preventDefault();
    if (!clipFile) {
      setFormError("Add an image for this video.");
      return;
    }
    setBusy("clip");
    setFormError(null);
    try {
      const form = new FormData();
      form.set("file", clipFile);
      form.set("prompt", clipPrompt);
      const response = await fetch("/api/prints/row/video", { method: "POST", body: form });
      const json = (await response.json()) as { error?: string; id?: string; kind?: "mp4" | "frames" };
      if (!response.ok || !json.id || !json.kind) throw new Error(json.error || "Could not make the video");
      setClip({ id: json.id, kind: json.kind });
      setStamp(Date.now());
      toast.success(json.kind === "frames" ? "Frame sequence saved on this desk" : "Mockup video saved on this desk");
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
          Upload a product image, pick Christmas, New Year, Easter, summer, autumn, winter, or nature, and
          generate 16 designs. They stay on this desk. Nothing is published from this form. A mockup video
          stays on this desk too, until you press Prepare for reels.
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
          <Label htmlFor="printify-product">Printify product</Label>
          <Input
            id="printify-product"
            value={query}
            autoComplete="off"
            placeholder="Search the Printify catalog"
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(null);
            }}
          />
          {searchNote ? <p className="mt-2 text-sm">{searchNote}</p> : null}
          {hits.length ? (
            <ul className="mt-2 max-h-48 space-y-1 overflow-auto rounded-md border border-border p-1">
              {hits.map((hit) => (
                <li key={hit.blueprintId}>
                  <button
                    type="button"
                    className="w-full rounded px-2 py-1 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      setPicked(hit);
                      setQuery(catalogLabel(hit));
                      setHits([]);
                    }}
                  >
                    {catalogLabel(hit)}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {picked ? <p className="mt-2 text-sm">{pickedLabel} is ready for a product image.</p> : null}
        </div>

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

        <div>
          <Label htmlFor="blank">Product</Label>
          <select
            id="blank"
            value={blank?.id || ""}
            onChange={(event) => setBlankId(event.target.value)}
            className="mt-1 h-9 w-full max-w-md rounded-md border border-border bg-background px-2 text-sm"
          >
            {products.length ? (
              products.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} · {row.product}
                </option>
              ))
            ) : (
              <option value="">Add a product image</option>
            )}
          </select>
          {blank ? (
            <p role="status" className="mt-2 text-sm">
              {blankNotice(blank)}
            </p>
          ) : (
            <p role="status" className="mt-2 text-sm">
              Add a product image to put that product in the list.
            </p>
          )}
          {quote?.printingLabel ? <p className="mt-1 text-sm">{quote.printingLabel}</p> : null}
          {quote?.shippingLabel ? <p className="mt-1 text-sm">{quote.shippingLabel}</p> : null}
          {quote?.note ? <p className="mt-1 text-sm">{quote.note}</p> : null}
          {quote?.description ? (
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{quote.description}</p>
          ) : null}
        </div>

        {hasProduct && blank ? (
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
          <Label htmlFor="season">Season</Label>
          <select
            id="season"
            value={theme}
            onChange={(event) => setTheme(event.target.value as PrintRowTheme)}
            className="mt-1 h-9 w-full max-w-md rounded-md border border-border bg-background px-2 text-sm"
          >
            {PRINT_ROW_SEASONS.map((item) => (
              <option key={item} value={item}>
                {PRINT_ROW_THEME_META[item].label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-muted-foreground">{PRINT_ROW_THEME_META[theme].note}</p>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Lettering</legend>
          <div role="radiogroup" aria-label="Lettering" className="mt-2 flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              <input type="radio" name="lettering" value="none" checked={words === "none"} onChange={() => setWords("none")} />
              No words
            </label>
            <label
              className={`inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                words === "words" ? "border-foreground bg-background" : "border-border"
              }`}
            >
              <input type="radio" name="lettering" value="words" checked={words === "words"} onChange={() => setWords("words")} />
              Words
            </label>
          </div>
        </fieldset>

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

        {blank?.collar ? (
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
          <Button type="submit" disabled={busy !== null || !hasProduct}>
            {busy === "generate" ? <Loader2 className="animate-spin" /> : null}
            Generate
          </Button>
          <p className="max-w-xl text-xs leading-5 text-muted-foreground">
            Generate asks Pollinations for 16 designs. Sharp composites each one onto the garment in this
            product photo and saves the PNGs on this desk. It does not draw the artwork.
          </p>
        </div>
      </form>

      <div className="min-w-0 space-y-2">
        <p className="text-sm text-muted-foreground">Scroll sideways for all 16.</p>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Make mockup video uses the full-resolution design image. Prepare for reels sends the video to Facebook and
          Instagram, and does not run until you press the button.
        </p>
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
                {catalogPage ? (
                  <p className="text-[11px] leading-4 text-muted-foreground">{CLEAN_PRODUCT_PHOTO_NOTE}</p>
                ) : null}
                {desk.videos[design.id] === "mp4" ? (
                  <video
                    key={`${design.id}-${stamp}`}
                    src={clipSrc(design.id)}
                    aria-label={`${design.title} mockup video`}
                    controls
                    playsInline
                    className="aspect-[9/16] w-full rounded-md bg-black object-contain"
                  />
                ) : null}
                {desk.videos[design.id] === "frames" ? (
                  <FrameSequence src={clipSrc(design.id)} alt={`${design.title} frame sequence`} />
                ) : null}
                {desk.videos[design.id] === "frames" ? (
                  <p className="text-sm leading-5">{MISSING_FFMPEG_NOTE}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!ready || busy !== null}
                    onClick={() => void onCardVideo(design.id)}
                  >
                    {busy === `video:${design.id}` ? <Loader2 className="animate-spin" /> : null}
                    Make mockup video
                  </Button>
                  {desk.videos[design.id] === "mp4" ? <VideoDownload id={design.id} /> : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => void onReels(design.id)}
                  >
                    {busy === `reels:${design.id}` ? <Loader2 className="animate-spin" /> : null}
                    Prepare for reels
                  </Button>
                </div>
                {reelNote[design.id] ? <p className="text-sm">{reelNote[design.id]}</p> : null}
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(checked[design.id])}
                    aria-label={`Submit ${design.title}`}
                    onChange={(event) =>
                      setChecked((current) => ({ ...current, [design.id]: event.target.checked }))
                    }
                  />
                  Submit this design
                </label>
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
                    {ready ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={picture(design.id, shown)}
                        alt=""
                        className="aspect-square w-full rounded-md border border-border object-contain"
                      />
                    ) : null}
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

      <form onSubmit={(event) => void onClipVideo(event)} className="max-w-xl space-y-3 rounded-xl border border-border bg-card p-4">
        <p className="font-medium">Mockup video</p>
        <p className="text-sm leading-6 text-muted-foreground">
          Add an image and a prompt. The prompt sets the move: zoom in, zoom out, left, right, up, or down.
          The desk writes a 1080×1920 video from that image. After Make video, the player and download
          sit under the still.
        </p>
        <div>
          <Label htmlFor="clip-image">Image</Label>
          <Input
            id="clip-image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => chooseClipFile(event.target.files?.[0] || null)}
          />
        </div>
        <div>
          <Label htmlFor="clip-prompt">Prompt</Label>
          <Textarea
            id="clip-prompt"
            rows={3}
            value={clipPrompt}
            placeholder="Slow zoom in on the print"
            onChange={(event) => setClipPrompt(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy !== null || !clipFile || !clipPrompt.trim()}>
          {busy === "clip" ? <Loader2 className="animate-spin" /> : null}
          Make video
        </Button>
        {clipPreview ? (
          <div className="flex flex-wrap items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={clipPreview}
              alt="Chosen still"
              className="aspect-[9/16] w-full max-w-xs rounded-md border border-border object-contain"
            />
            {clip?.kind === "frames" ? <p className="max-w-xs text-sm leading-6">{MISSING_FFMPEG_NOTE}</p> : null}
          </div>
        ) : null}
        {clip?.kind === "mp4" ? (
          <>
            <video
              key={`${clip.id}-${stamp}`}
              src={clipSrc(clip.id)}
              aria-label="Prompt mockup video"
              controls
              playsInline
              className="aspect-[9/16] w-full max-w-xs rounded-md bg-black object-contain"
            />
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <a
                  href={`/api/prints/row/video?id=${encodeURIComponent(clip.id)}&download=1`}
                  download={`${clip.id}.mp4`}
                />
              }
            >
              Download
            </Button>
          </>
        ) : null}
        {clip?.kind === "frames" ? <FrameSequence src={clipSrc(clip.id)} alt="Prompt frame sequence" /> : null}
      </form>

      <div className="space-y-3">
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Submit sends only the checked designs. Each one is a new unpublished product titled Desk · . It does
          not publish, and it does not change Etsy or Shopify. The print file is the still image.
        </p>
        <Button type="button" onClick={() => void onSubmit()} disabled={busy !== null || chosen.length === 0}>
          {busy === "submit" ? <Loader2 className="animate-spin" /> : null}
          Submit {chosen.length} to Printify
        </Button>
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
