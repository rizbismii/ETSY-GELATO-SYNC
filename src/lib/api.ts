import { DESK_PAGE_INSTEAD_OF_DATA, parseDeskJson } from "./desk-json.ts";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  let data: T & { error?: string };
  try {
    data = parseDeskJson<T & { error?: string }>(await response.text());
  } catch (error) {
    throw new Error((error as Error).message || DESK_PAGE_INSTEAD_OF_DATA);
  }
  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}
