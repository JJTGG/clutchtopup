// Search is presentation-only: it never changes eligibility, prices, or
// database queries. Only already authorized catalogue rows are searched.
export const MAX_SEARCH_LENGTH = 80;
export type SearchQuery =
  | { state: "valid"; text: string; terms: readonly string[] }
  | { state: "invalid"; text: "" };

export function parseSearchQuery(value: unknown): SearchQuery {
  if (value === undefined) return { state: "valid", text: "", terms: [] };
  if (typeof value !== "string" || value.length > MAX_SEARCH_LENGTH ||
      /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)) {
    return { state: "invalid", text: "" };
  }
  const text = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (text.length > MAX_SEARCH_LENGTH || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(text)) {
    return { state: "invalid", text: "" };
  }
  return { state: "valid", text, terms: text ? text.toLowerCase().split(" ") : [] };
}

type Searchable = { name: string; description: string | null };

export function filterCatalogue<T extends Searchable>(rows: readonly T[], query: SearchQuery): T[] {
  if (query.state === "invalid") return [];
  if (!query.terms.length) return [...rows];
  return rows.filter(row => {
    const searchable = [row.name, row.description ?? ""].map(value => value.normalize("NFKC").toLowerCase());
    return query.terms.every(term => searchable.some(value => value.includes(term)));
  });
}
