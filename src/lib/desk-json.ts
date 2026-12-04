/** Shown when an API answer is an HTML page, including a gateway error page. */
export const DESK_PAGE_INSTEAD_OF_DATA = "The desk returned a page instead of data. The form is still here.";

export function parseDeskJson<T>(raw: string): T {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("<")) throw new Error(DESK_PAGE_INSTEAD_OF_DATA);
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(DESK_PAGE_INSTEAD_OF_DATA);
  }
}
