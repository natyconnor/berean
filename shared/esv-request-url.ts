/**
 * The ESV API request for one passage, as HTML. The server and
 * `scripts/capture-esv-html.mjs` share it, so test fixtures hold what the app
 * really gets.
 */
export function esvHtmlUrl(query: string): string {
  const params = new URLSearchParams({
    q: query,
    "include-headings": "true",
    "include-subheadings": "true",
    "include-verse-numbers": "true",
    "include-first-verse-numbers": "true",
    "include-footnotes": "false",
    "include-footnote-body": "false",
    "include-passage-references": "false",
    "include-audio-link": "false",
    "include-copyright": "true",
    "include-short-copyright": "false",
    "wrapping-div": "false",
    "inline-styles": "false",
  });
  return `https://api.esv.org/v3/passage/html/?${params}`;
}
