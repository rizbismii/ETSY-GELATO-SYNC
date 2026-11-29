export type ImageEditMode = "none" | "words";

const NO_WORDS =
  "No words, no letters, no numbers, no typography, no captions, and no signatures.";

/** The description he typed. No words stays on unless Words is the mode. */
export function imageEditPrompt(description: string, mode: ImageEditMode) {
  const text = description.trim();
  if (!text) throw new Error("Write a description for the image edit");
  if (text.length > 4000) throw new Error("Description is too long");
  if (mode === "words") return text;
  return `${text} ${NO_WORDS}`;
}
