import { prepareDailyBatch, soldPrintifyTemplate } from "./daily-batch.ts";

export const ADD_DESIGN_IMAGE_FIRST = "Add a design image first";
export const ADD_TEMPLATE_PRODUCT_IMAGE_FIRST = "Add a template product image first";

/** Local shop product photo, such as /catalog/catalog-tee-bloom.jpg. Remote URLs do not count. */
export function isLocalCatalogProductPhoto(url: string) {
  return /^\/catalog\/catalog-[a-z0-9-]+\.(png|jpe?g|webp)$/i.test(url.trim());
}

/**
 * Product photo for this design and template choice.
 * Own blank uses that design's catalog photo. A sold template uses its catalog photo.
 */
export function catalogProductPhotoUrl(designId: string, templateId: string) {
  const key = templateId.trim() || "own-blank";
  if (key === "own-blank") {
    return prepareDailyBatch().find((row) => row.id === designId)?.mockup || "";
  }
  return soldPrintifyTemplate(key)?.mockup || "";
}

/** Null when Make product mockup can run. Otherwise the short reason shown on the card. */
export function productMockupHoldReason(input: {
  hasDesignImage: boolean;
  hasTemplateProductImage: boolean;
}) {
  if (!input.hasDesignImage) return ADD_DESIGN_IMAGE_FIRST;
  if (!input.hasTemplateProductImage) return ADD_TEMPLATE_PRODUCT_IMAGE_FIRST;
  return null;
}
