/**
 * JSON for a `<script type="application/ld+json">`.
 *
 * `JSON.stringify` does not escape `<`, so a product description containing
 * `</script>` closed the element and whatever followed was parsed as HTML — a
 * stored XSS any editor (or the import feed) could plant on a product page
 * (security review). Escaping `<`, `>` and `&` as \u-sequences keeps the JSON
 * identical to a JSON parser and inert to the HTML parser; U+2028/2029 are
 * escaped too, for the engines that treat them as line breaks.
 */
const LINE_SEPARATOR = new RegExp(String.fromCharCode(0x2028), "g");
const PARAGRAPH_SEPARATOR = new RegExp(String.fromCharCode(0x2029), "g");

export function jsonLdScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(LINE_SEPARATOR, "\\u2028")
    .replace(PARAGRAPH_SEPARATOR, "\\u2029");
}
