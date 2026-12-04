import { CLOTHING_COLORS, TEE_COLORS } from "./clothing.ts";
import { FERNORA_COLLAR_PRINT, SOLD_PRINTIFY_TEMPLATES } from "./daily-batch.ts";

/** Shown on the page when the Pollinations key is not saved. The form stays up. */
export const MISSING_IMAGE_KEY = "Save a Pollinations key on this page to generate the 16 designs";

export const PRINT_ROW_THEMES = ["festive", "nature", "wildlife"] as const;
export type PrintRowTheme = (typeof PRINT_ROW_THEMES)[number];

export const PRINT_ROW_THEME_META: Record<PrintRowTheme, { label: string; note: string }> = {
  festive: {
    label: "Festive",
    note: "New Zealand summer festive, pohutukawa and fern",
  },
  nature: {
    label: "Nature",
    note: "Bush ferns, kowhai, and quiet light",
  },
  wildlife: {
    label: "Wildlife",
    note: "Native birds and coastal animals",
  },
};

type Subject = { slug: string; title: string; subject: string };

const SUBJECTS: Record<PrintRowTheme, readonly Subject[]> = {
  festive: [
    { slug: "pohutukawa-bells", title: "Pohutukawa bells", subject: "A spray of red pohutukawa bells and one silver fern, open and uncrowded" },
    { slug: "gold-ribbon", title: "Gold ribbon", subject: "A gold ribbon curling around a single fern frond" },
    { slug: "summer-wreath", title: "Summer wreath", subject: "A round wreath of fern and red pohutukawa, with space in the middle" },
    { slug: "berry-sprig", title: "Berry sprig", subject: "A small sprig of red berries and fern tips" },
    { slug: "candle-fern", title: "Candle fern", subject: "One candle flame among dark green fern fronds" },
    { slug: "harbour-star", title: "Harbour star", subject: "A single star above a quiet harbour and a fern in the foreground" },
    { slug: "gifted-kowhai", title: "Gifted kowhai", subject: "Kowhai flowers gathered with a thin red thread" },
    { slug: "midnight-bloom", title: "Midnight bloom", subject: "Pohutukawa flowers in dusk blue with a warm centre" },
    { slug: "paper-star", title: "Paper star", subject: "A folded paper star beside one fern frond" },
    { slug: "coastal-light", title: "Coastal light", subject: "Warm evening light on a coastal fern" },
    { slug: "bell-fern", title: "Bell and fern", subject: "One bell and a silver fern, simple and readable at small size" },
    { slug: "festive-plate", title: "Festive plate", subject: "A botanical study plate of festive native flowers on cream" },
    { slug: "window-fern", title: "Window fern", subject: "A fern seen in warm window light" },
    { slug: "red-cluster", title: "Red cluster", subject: "A tight cluster of red pohutukawa stamens" },
    { slug: "quiet-branch", title: "Quiet branch", subject: "One flowering branch with plenty of empty ground" },
    { slug: "first-star", title: "First star", subject: "The first evening star and a new fern frond" },
  ],
  nature: [
    { slug: "bush-fern", title: "Bush fern", subject: "A large bush fern with layered fronds in deep green" },
    { slug: "kowhai-stem", title: "Kowhai stem", subject: "A single kowhai stem with yellow flowers, uncrowded" },
    { slug: "grove-light", title: "Grove light", subject: "Soft light through a fern grove" },
    { slug: "moss-frond", title: "Moss frond", subject: "A fern frond lying on green moss" },
    { slug: "river-fern", title: "River fern", subject: "A fern beside a dark river stone" },
    { slug: "canopy-light", title: "Canopy light", subject: "Dappled light under a native canopy" },
    { slug: "new-crozier", title: "New crozier", subject: "One fern crozier just opening" },
    { slug: "rain-fern", title: "Rain fern", subject: "Rain on a silver fern, a few clear drops" },
    { slug: "forest-floor", title: "Forest floor", subject: "A quiet study of the forest floor, fern and leaf litter" },
    { slug: "silver-fern", title: "Silver fern", subject: "The underside of a silver fern, pale and graphic" },
    { slug: "tree-fern", title: "Tree fern", subject: "The crown of a tree fern against a light sky" },
    { slug: "green-gully", title: "Green gully", subject: "A narrow green gully of ferns" },
    { slug: "leaf-vein", title: "Leaf vein", subject: "A close study of one leaf and its veins" },
    { slug: "quiet-undergrowth", title: "Undergrowth", subject: "Low undergrowth in even, soft light" },
    { slug: "mist-fern", title: "Mist fern", subject: "Ferns fading into morning mist" },
    { slug: "native-grass", title: "Native grass", subject: "Native grass seed heads beside a small fern" },
  ],
  wildlife: [
    { slug: "tui", title: "Tui", subject: "A tui perched on a kowhai branch, drawn clearly" },
    { slug: "fantail", title: "Fantail", subject: "A fantail with its tail fanned, among fern tips" },
    { slug: "kiwi", title: "Kiwi", subject: "A kiwi among ferns at ground level" },
    { slug: "gannet", title: "Gannet", subject: "A gannet in flight over a pale coast" },
    { slug: "morepork", title: "Morepork", subject: "A morepork on a branch, large calm eyes" },
    { slug: "pukeko", title: "Pukeko", subject: "A pukeko standing in reeds" },
    { slug: "korora", title: "Korora", subject: "A little blue penguin on a rock" },
    { slug: "hectors-dolphin", title: "Hector's dolphin", subject: "One Hector's dolphin in clear water" },
    { slug: "kereru", title: "Kereru", subject: "A kereru on a branch with a broad tail" },
    { slug: "fernbird", title: "Fernbird", subject: "A fernbird among dry fern stalks" },
    { slug: "jewelled-gecko", title: "Jewelled gecko", subject: "A jewelled gecko on a green leaf" },
    { slug: "royal-albatross", title: "Royal albatross", subject: "A royal albatross with long wings, plenty of sky" },
    { slug: "kea", title: "Kea", subject: "A kea in profile, olive feathers" },
    { slug: "bellbird", title: "Bellbird", subject: "A bellbird on a thin branch" },
    { slug: "oystercatcher", title: "Oystercatcher", subject: "A variable oystercatcher on wet sand" },
    { slug: "fur-seal", title: "Fur seal", subject: "A New Zealand fur seal resting on rock" },
  ],
};

export type PrintRowDesign = {
  id: string;
  theme: PrintRowTheme;
  themeLabel: string;
  blankId: string;
  blankName: string;
  product: string;
  placement: string;
  size: string;
  title: string;
  subject: string;
  prompt: string;
  collar: typeof FERNORA_COLLAR_PRINT | null;
};

export type BlankSwatch = { name: string; uid: string; hex: string };

export function parsePrintRowTheme(value: string): PrintRowTheme {
  if ((PRINT_ROW_THEMES as readonly string[]).includes(value)) return value as PrintRowTheme;
  throw new Error("Choose festive, nature, or wildlife");
}

export function parsePrintRowBlank(value: string) {
  const blank = SOLD_PRINTIFY_TEMPLATES.find((row) => row.id === value);
  if (!blank) throw new Error("Choose a blank the shop already sells");
  return blank;
}

export function blankNotice(blank: { name: string; product: string }) {
  return `${blank.name} · ${blank.product} is selected.`;
}

/** Colours already stored for this blank. No shop call. */
export function blankColorSwatches(blankId: string): BlankSwatch[] {
  const rows =
    blankId === "live_tee_bloom" ? TEE_COLORS : blankId === "live_hoodie_bloom" ? CLOTHING_COLORS : [];
  return rows.map((row) => ({ name: row.name, uid: row.uid, hex: row.hex }));
}

export function printRowDesigns(theme: PrintRowTheme, blankId: string): PrintRowDesign[] {
  const blank = parsePrintRowBlank(blankId);
  const meta = PRINT_ROW_THEME_META[theme];
  return SUBJECTS[theme].map((art) => {
    const collar = blank.collar ? FERNORA_COLLAR_PRINT : null;
    const design: PrintRowDesign = {
      id: `${theme}-${art.slug}`,
      theme,
      themeLabel: meta.label,
      blankId: blank.id,
      blankName: blank.name,
      product: blank.product,
      placement: blank.placement,
      size: blank.size,
      title: art.title,
      subject: art.subject,
      prompt: "",
      collar,
    };
    design.prompt = printRowPrompt(design);
    return design;
  });
}

export function printRowDesignIds() {
  const ids: string[] = [];
  for (const theme of PRINT_ROW_THEMES) {
    for (const art of SUBJECTS[theme]) ids.push(`${theme}-${art.slug}`);
  }
  return ids;
}

export function printRowMockupName(designId: string, blankId: string) {
  if (!printRowDesignIds().includes(designId)) throw new Error("Unknown design");
  parsePrintRowBlank(blankId);
  const name = `${designId}-${blankId}-mockup.png`;
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*\.png$/.test(name)) throw new Error("Unknown design");
  return name;
}

/** A prompt that asks for a mockup is composited. Anything else edits the design. */
export function editAsksForMockup(prompt: string) {
  return /\bmock-?up\b/i.test(prompt);
}

export function printRowPrompt(design: Pick<PrintRowDesign, "product" | "placement" | "size" | "subject" | "themeLabel" | "collar">) {
  const collar = design.collar
    ? "Leave the Fernora wordmark off this front file. The collar print carries the brand logo."
    : "";
  return [
    `${design.themeLabel} print-ready artwork for a ${design.product}, ${design.placement.toLowerCase()}, ${design.size}.`,
    `${design.subject}.`,
    "The uploaded photo is the product this art is for. Draw a new design. Do not redraw the garment, the room, or a mockup.",
    "No watermark.",
    collar,
    "No words, no letters, no numbers, no typography, no captions, and no signatures.",
  ]
    .filter(Boolean)
    .join(" ");
}
