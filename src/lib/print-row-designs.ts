import { CLOTHING_COLORS, TEE_COLORS } from "./clothing.ts";
import { FERNORA_COLLAR_PRINT, SOLD_PRINTIFY_TEMPLATES } from "./daily-batch.ts";

/** Shown on the page when the Pollinations key is not saved. The form stays up. */
export const MISSING_IMAGE_KEY = "Save a Pollinations key on this page to generate the 16 designs";

/** Shown on each card when the upload is a catalog page rather than a clean product photo. */
export const CLEAN_PRODUCT_PHOTO_NOTE = "A clean product photo gives a true mockup.";

export const PRINT_ROW_SEASONS = ["christmas", "new-year", "easter", "summer", "autumn", "winter", "nature"] as const;
export type PrintRowTheme = (typeof PRINT_ROW_SEASONS)[number];

export const PRINT_ROW_WORDS = ["none", "words"] as const;
export type PrintRowWords = (typeof PRINT_ROW_WORDS)[number];

export const PRINT_ROW_THEME_META: Record<PrintRowTheme, { label: string; note: string }> = {
  christmas: { label: "Christmas", note: "English Christmas, holly and pine" },
  "new-year": { label: "New Year", note: "New Year light, ribbon and stars" },
  easter: { label: "Easter", note: "Easter blossom, eggs and spring flowers" },
  summer: { label: "Summer", note: "English summer, meadow and coast" },
  autumn: { label: "Autumn", note: "Autumn leaves, berries and harvest" },
  winter: { label: "Winter", note: "Winter frost, holly and pine" },
  nature: { label: "Nature", note: "Quiet plants and open ground" },
};

/** One line for the whole season, used only when Words is chosen. */
export const PRINT_ROW_WORD_LINE: Record<PrintRowTheme, string> = {
  christmas: "Merry Christmas",
  "new-year": "Happy New Year",
  easter: "Happy Easter",
  summer: "Happy summer",
  autumn: "Hello autumn",
  winter: "Hello winter",
  nature: "Out in nature",
};

type Subject = { slug: string; title: string; subject: string };

const SUBJECTS: Record<PrintRowTheme, readonly Subject[]> = {
  christmas: [
    { slug: "holly-sprig", title: "Holly sprig", subject: "A sprig of holly with red berries, open and uncrowded" },
    { slug: "gold-ribbon", title: "Gold ribbon", subject: "A gold ribbon curling beside a pine sprig" },
    { slug: "christmas-wreath", title: "Christmas wreath", subject: "A round wreath of holly and pine, with space in the middle" },
    { slug: "berry-cluster", title: "Berry cluster", subject: "A small cluster of red berries and dark green leaves" },
    { slug: "candle-pine", title: "Candle and pine", subject: "One candle flame among pine needles" },
    { slug: "paper-star", title: "Paper star", subject: "A folded paper star beside a holly leaf" },
    { slug: "mistletoe", title: "Mistletoe", subject: "A small bunch of mistletoe with white berries" },
    { slug: "red-bauble", title: "Red bauble", subject: "One red bauble hanging from a pine twig" },
    { slug: "pine-branch", title: "Pine branch", subject: "A single pine branch with a few cones" },
    { slug: "robin", title: "Robin", subject: "An English robin perched on a holly branch" },
    { slug: "ivy-bells", title: "Ivy and bells", subject: "Ivy leaves and one simple bell, readable at small size" },
    { slug: "window-light", title: "Window light", subject: "Warm window light on a pine sprig" },
    { slug: "red-bow", title: "Red bow", subject: "A red bow with one holly leaf" },
    { slug: "fir-cone", title: "Fir cone", subject: "One fir cone and a few needles on a pale ground" },
    { slug: "snow-holly", title: "Snow and holly", subject: "Holly leaves with a light dusting of snow" },
    { slug: "lantern", title: "Lantern", subject: "A small lantern glowing among pine branches" },
  ],
  "new-year": [
    { slug: "first-star", title: "First star", subject: "The first star in a clear night sky" },
    { slug: "gold-curl", title: "Gold curl", subject: "A gold ribbon curl on a pale ground" },
    { slug: "midnight-bell", title: "Midnight bell", subject: "One bell and a ribbon, simple and readable" },
    { slug: "sparkler", title: "Sparkler", subject: "A single sparkler with a short trail of light" },
    { slug: "paper-fan", title: "Paper fan", subject: "A folded paper fan in gold and cream" },
    { slug: "dawn-sky", title: "Dawn sky", subject: "A quiet dawn sky with one star fading" },
    { slug: "confetti", title: "Confetti", subject: "A few pieces of gold and red confetti, uncrowded" },
    { slug: "laurel", title: "Laurel", subject: "A small laurel sprig tied with a thin ribbon" },
    { slug: "candle-hour", title: "Candle hour", subject: "One candle burning, with no clock numbers" },
    { slug: "new-leaf", title: "New leaf", subject: "One new leaf opening on a thin branch" },
    { slug: "star-trail", title: "Star trail", subject: "A short trail of stars across a deep blue sky" },
    { slug: "ribbon-bow", title: "Ribbon bow", subject: "A cream ribbon bow, simple and graphic" },
    { slug: "doorway-light", title: "Doorway light", subject: "Warm light in an open doorway" },
    { slug: "glass-light", title: "Glass light", subject: "Light caught in a clear glass, with no label" },
    { slug: "quiet-burst", title: "Quiet burst", subject: "A small burst of light in a night sky" },
    { slug: "first-dawn", title: "First dawn", subject: "The first light of the year on a bare branch" },
  ],
  easter: [
    { slug: "blossom-branch", title: "Blossom branch", subject: "A branch of white blossom, open and uncrowded" },
    { slug: "speckled-egg", title: "Speckled egg", subject: "One speckled egg on a pale ground" },
    { slug: "daffodil", title: "Daffodil", subject: "A single daffodil with space around it" },
    { slug: "spring-lamb", title: "Spring lamb", subject: "A young lamb standing in short grass" },
    { slug: "nest", title: "Nest", subject: "A small nest with three pale eggs" },
    { slug: "spring-wreath", title: "Spring wreath", subject: "A wreath of blossom and leaves, with space in the middle" },
    { slug: "bluebells", title: "Bluebells", subject: "A small cluster of bluebells" },
    { slug: "pussy-willow", title: "Pussy willow", subject: "A stem of pussy willow, simple and graphic" },
    { slug: "tulip", title: "Tulip", subject: "One tulip on a pale ground" },
    { slug: "egg-ribbon", title: "Egg and ribbon", subject: "One egg with a thin ribbon" },
    { slug: "meadow", title: "Meadow", subject: "A strip of spring meadow with a few flowers" },
    { slug: "chick", title: "Chick", subject: "A small chick, drawn clearly" },
    { slug: "willow", title: "Willow", subject: "A few willow leaves on a thin stem" },
    { slug: "spring-rain", title: "Spring rain", subject: "Rain on blossom, a few clear drops" },
    { slug: "egg-basket", title: "Egg basket", subject: "A small basket of eggs, with no pattern of letters" },
    { slug: "primrose", title: "Primrose", subject: "A cluster of primroses" },
  ],
  summer: [
    { slug: "wildflower", title: "Wildflower", subject: "A single wildflower stem, uncrowded" },
    { slug: "coastal-light", title: "Coastal light", subject: "Warm evening light on a grassy coast" },
    { slug: "daisy-chain", title: "Daisy chain", subject: "A short daisy chain on a pale ground" },
    { slug: "poppy", title: "Poppy", subject: "One poppy, open and readable at small size" },
    { slug: "sea-grass", title: "Sea grass", subject: "Sea grass bending in a light wind" },
    { slug: "buttercup", title: "Buttercup", subject: "A few buttercups in even light" },
    { slug: "swallow", title: "Swallow", subject: "A swallow in flight, with plenty of sky" },
    { slug: "meadow-bee", title: "Meadow bee", subject: "A bee on a flower, drawn clearly" },
    { slug: "long-light", title: "Long light", subject: "Long evening light across a field" },
    { slug: "wheat", title: "Wheat", subject: "A few heads of wheat" },
    { slug: "garden-gate", title: "Garden gate", subject: "A simple garden gate in summer light, with no sign" },
    { slug: "cornflower", title: "Cornflower", subject: "A sprig of cornflowers" },
    { slug: "cloud-field", title: "Cloud and field", subject: "One cloud over a green field" },
    { slug: "lavender", title: "Lavender", subject: "A stem of lavender" },
    { slug: "picnic-check", title: "Picnic check", subject: "A corner of a checked cloth and a wildflower" },
    { slug: "hedgerow", title: "Hedgerow", subject: "A short study of a summer hedgerow" },
  ],
  autumn: [
    { slug: "oak-leaf", title: "Oak leaf", subject: "One oak leaf, veins clear" },
    { slug: "rowan-berries", title: "Rowan berries", subject: "A sprig of rowan berries" },
    { slug: "conker", title: "Conker", subject: "One conker and its shell" },
    { slug: "beech-leaf", title: "Beech leaf", subject: "A copper beech leaf on a pale ground" },
    { slug: "blackberry", title: "Blackberry", subject: "A blackberry sprig with a few ripe berries" },
    { slug: "rose-hip", title: "Rose hip", subject: "Rose hips on a thorny stem" },
    { slug: "acorn", title: "Acorn", subject: "One acorn and an oak leaf" },
    { slug: "fallen-leaves", title: "Fallen leaves", subject: "A small pile of fallen leaves" },
    { slug: "harvest-wheat", title: "Harvest wheat", subject: "Wheat heads in warm light" },
    { slug: "apple-leaf", title: "Apple and leaf", subject: "One apple with a leaf, and no label" },
    { slug: "misty-lane", title: "Misty lane", subject: "A lane fading into autumn mist" },
    { slug: "horse-chestnut", title: "Horse chestnut", subject: "A horse chestnut leaf" },
    { slug: "amber-light", title: "Amber light", subject: "Amber light through autumn trees" },
    { slug: "seed-head", title: "Seed head", subject: "A dry seed head beside a leaf" },
    { slug: "pumpkin", title: "Pumpkin", subject: "One pumpkin with a stem, no carved face" },
    { slug: "hedge-berry", title: "Hedge berry", subject: "Berries in a hedge, a small study" },
  ],
  winter: [
    { slug: "frost-leaf", title: "Frost leaf", subject: "Frost crystals on one leaf" },
    { slug: "snow-holly", title: "Holly in snow", subject: "Holly with a light cover of snow" },
    { slug: "pine-snow", title: "Pine in snow", subject: "A pine branch dusted with snow" },
    { slug: "winter-robin", title: "Winter robin", subject: "An English robin in snow" },
    { slug: "bare-branch", title: "Bare branch", subject: "A bare branch against a pale sky" },
    { slug: "snowfall", title: "Snowfall", subject: "A few clear snowflakes, uncrowded" },
    { slug: "window-frost", title: "Window frost", subject: "Frost patterns on a window" },
    { slug: "evergreen", title: "Evergreen", subject: "A small evergreen sprig" },
    { slug: "snowdrop", title: "Snowdrop", subject: "A snowdrop just opening" },
    { slug: "winter-lantern", title: "Winter lantern", subject: "A lantern glowing in snow" },
    { slug: "icicle", title: "Icicle", subject: "A few icicles on a dark branch" },
    { slug: "winter-berry", title: "Winter berry", subject: "Red berries on a snowy twig" },
    { slug: "moon-snow", title: "Moon and snow", subject: "A moon over a snowy field" },
    { slug: "fir-ribbon", title: "Fir and ribbon", subject: "A fir sprig with a thin red ribbon" },
    { slug: "quiet-light", title: "Quiet light", subject: "A warm light in a winter window, with no sign" },
    { slug: "frost-pattern", title: "Frost pattern", subject: "A frost pattern like a fern, graphic and pale" },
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
};

export type PrintRowBlank = {
  id: string;
  name: string;
  product: string;
  placement: string;
  size: string;
  collar: boolean;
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
  if ((PRINT_ROW_SEASONS as readonly string[]).includes(value)) return value as PrintRowTheme;
  throw new Error("Choose a season");
}

export function parsePrintRowWords(value: unknown): PrintRowWords {
  return value === "words" ? "words" : "none";
}

export function parsePrintRowBlank(value: string): PrintRowBlank {
  const sold = SOLD_PRINTIFY_TEMPLATES.find((row) => row.id === value);
  if (sold) {
    return {
      id: sold.id,
      name: sold.name,
      product: sold.product,
      placement: sold.placement,
      size: sold.size,
      collar: sold.collar,
    };
  }
  if (/^blueprint_[1-9][0-9]*$/.test(value)) {
    return {
      id: value,
      name: "Printify product",
      product: "Printify",
      placement: "Front",
      size: "Printify",
      collar: false,
    };
  }
  throw new Error("Choose a Printify product");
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

export function printRowDesigns(
  theme: PrintRowTheme,
  blankId: string,
  options?: { words?: PrintRowWords; blank?: PrintRowBlank },
): PrintRowDesign[] {
  const blank = options?.blank?.id === blankId ? options.blank : parsePrintRowBlank(blankId);
  const words = options?.words === "words" ? "words" : "none";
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
    design.prompt = printRowPrompt(design, words);
    return design;
  });
}

/** Designs whose checkbox is on. One id is enough. Unknown ids are left out. */
export function printRowCheckedDesigns(
  theme: string,
  blankId: string,
  checked: readonly string[],
  words: PrintRowWords = "none",
) {
  const rows = printRowDesigns(parsePrintRowTheme(theme), parsePrintRowBlank(blankId).id, { words });
  const wanted = new Set(checked);
  return rows.filter((row) => wanted.has(row.id));
}

export function printRowDesignIds() {
  const ids: string[] = [];
  for (const theme of PRINT_ROW_SEASONS) {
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

export function printRowPrompt(
  design: Pick<PrintRowDesign, "product" | "placement" | "size" | "subject" | "theme" | "themeLabel" | "collar">,
  words: PrintRowWords = "none",
) {
  const collar = design.collar
    ? "Leave the Fernora wordmark off this front file. The collar print carries the brand logo."
    : "";
  const lettering =
    words === "words"
      ? `Include this line once, sharp and readable: "${PRINT_ROW_WORD_LINE[design.theme]}". No other lettering.`
      : "No words, no letters, no numbers, no typography, no captions, and no signatures.";
  return [
    `${design.themeLabel} print-ready artwork for a ${design.product}, ${design.placement.toLowerCase()}, ${design.size}.`,
    `${design.subject}.`,
    "The uploaded photo is the product this art is for. Draw a new design. Do not redraw the garment, the room, or a mockup.",
    "No watermark.",
    collar,
    lettering,
  ]
    .filter(Boolean)
    .join(" ");
}
