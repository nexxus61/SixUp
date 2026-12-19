// SixUp — "verify the source" links on the finish screen.
//
// A link is shown only for a safe http(s) URL (sanitizeSourceUrl). The data files' sourceRef values are
// identifiers rather than URLs (e.g. "Wikidata Q90 P625", "World Bank NY.GDP.MKTP.CD BRB 2023"), so
// sourceRefToUrl() uses an explicit URL when one is present, otherwise builds the item's Wikidata page
// from its QID. Sources without a QID (World Bank, REST Countries only) get no link; the category source
// note below the list still names them. Opening a link is the player's choice: the app itself never
// requests these pages.

/**
 * The URL if it is an absolute http: or https: URL, else null (javascript:, data:, relative or broken
 * values are refused).
 * @param {unknown} value
 * @returns {string|null}
 */
export function sanitizeSourceUrl(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^https?:\/\//i.test(text)) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname || url.username || url.password) {
    return null;
  }
  return url.href;
}

/**
 * Verification URL for a card's sourceRef, or null.
 * @param {string} sourceRef
 */
export function sourceRefToUrl(sourceRef) {
  if (typeof sourceRef !== "string") return null;
  const explicit = sourceRef.match(/https?:\/\/\S+/i);
  if (explicit) return sanitizeSourceUrl(explicit[0].replace(/[),.;]+$/, ""));
  const qid = sourceRef.match(/\bWikidata (Q[1-9]\d*)\b/);
  if (!qid) return null;
  const property = sourceRef.slice(qid.index + qid[0].length).match(/^\s+(P[1-9]\d*)\b/);
  return sanitizeSourceUrl(`https://www.wikidata.org/wiki/${qid[1]}${property ? `#${property[1]}` : ""}`);
}
