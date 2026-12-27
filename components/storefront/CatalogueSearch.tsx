import { MAX_SEARCH_LENGTH, type SearchQuery } from "@/lib/catalog/discovery";

type SearchScope = "games" | "top-ups";

export function CatalogueSearch({ action, query, scope }: {
  action: string;
  query: SearchQuery;
  scope: SearchScope;
}) {
  const label = scope === "games" ? "Search games" : "Search top-ups";
  const invalid = query.state === "invalid";
  return (
    <form method="get" action={action} role="search" aria-label={label} className="catalogue-search">
      <label htmlFor="catalogue-query">{label}</label>
      <div className="catalogue-search-controls">
        <input key={`${query.state}:${query.text}`} id="catalogue-query" name="q" type="search" defaultValue={query.text}
          placeholder={scope === "games" ? "Game name or description" : "Top-up name or description"}
          autoComplete="off" maxLength={MAX_SEARCH_LENGTH}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "catalogue-query-error" : undefined} />
        <button className="primary-action" type="submit">Search</button>
        {(invalid || query.text) && <a className="secondary-action" href={action}>Clear search</a>}
      </div>
      {invalid && <p id="catalogue-query-error" className="catalogue-query-error">
        Enter a single search of up to {MAX_SEARCH_LENGTH} characters without control characters.
      </p>}
    </form>
  );
}
