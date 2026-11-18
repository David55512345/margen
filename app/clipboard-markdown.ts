import { splitMath } from "./math-text";

/** Convert only structural clipboard HTML; never insert HTML into the reader. */
export function clipboardMarkdown(html: string, plain: string, document: Document): string | null {
  if (!html || html.length > 1_000_000) return null;
  // Copy-answer buttons already supply Markdown. Keep their original source.
  if (/(?:^|\n)\s*(?:#{1,6}\s|[-*+]\s|```)|\*\*[^*]+\*\*/.test(plain)) return null;
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;
  if (!root.querySelector("p,div,br,ul,ol,strong,b,em,i,pre,table,h1,h2,h3,h4,h5,h6,math,.katex,[data-math],[data-latex]")) return null;
  const escape = (text: string) => text.replace(/[\\`*_\[\]<>#|]/g, "\\$&");
  const children = (node: Node): string => Array.from(node.childNodes).map(walk).join("");
  function walk(node: Node): string {
    if (node.nodeType === 3) return splitMath((node.textContent ?? "").replace(/\s+/g, " "))
      .map((part) => part.formula ? part.source : escape(part.text)).join("");
    if (node.nodeType !== 1) return "";
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (/^(script|style|noscript|iframe|object|embed|svg|button|input|select|textarea)$/.test(tag)) return "";
    if (element.matches(".katex-display,.katex,math,[data-math],[data-latex]")) {
      const latex = element.querySelector('annotation[encoding="application/x-tex"]')?.textContent
        ?? element.getAttribute("data-math") ?? element.getAttribute("data-latex");
      if (latex?.trim()) {
        const display = element.classList.contains("katex-display") || element.getAttribute("display") === "block";
        return display ? `\n\n\\[${latex.trim()}\\]\n\n` : `\\(${latex.trim()}\\)`;
      }
      // When no source is available, keep one readable representation, not the
      // hidden MathML plus every visual KaTeX glyph duplicated together.
      const accessible = element.getAttribute("aria-label") ?? element.querySelector(".katex-mathml")?.textContent;
      if (accessible) return escape(accessible);
    }
    if (tag === "br") return "\n";
    if (tag === "img") return escape(element.getAttribute("alt") ?? "");
    if (tag === "pre") {
      const code = element.textContent ?? "";
      const fence = "`".repeat(Math.max(3, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length + 1)));
      return `\n\n${fence}\n${code}\n${fence}\n\n`;
    }
    if (tag === "code") {
      const code = element.textContent ?? "";
      const fence = "`".repeat(Math.max(1, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length + 1)));
      return `${fence} ${code} ${fence}`;
    }
    if (tag === "ul" || tag === "ol") {
      const start = Number(element.getAttribute("start")) || 1;
      const items = Array.from(element.children).filter((child) => child.tagName === "LI");
      return "\n\n" + items.map((item, index) => {
        const marker = tag === "ol" ? `${start + index}. ` : "- ";
        return marker + children(item).trim().replace(/\n/g, "\n" + " ".repeat(marker.length));
      }).join("\n") + "\n\n";
    }
    if (tag === "table") {
      const rows = Array.from(element.querySelectorAll("tr")).map((row) => Array.from(row.children)
        .filter((cell) => /^(TH|TD)$/.test(cell.tagName)).map((cell) => children(cell).trim().replace(/\n+/g, " ")));
      if (!rows.length) return "";
      const width = Math.max(...rows.map((row) => row.length));
      const line = (row: string[]) => "| " + Array.from({ length: width }, (_, i) => row[i] ?? "").join(" | ") + " |";
      return `\n\n${line(rows[0])}\n${line(Array(width).fill("---"))}\n${rows.slice(1).map(line).join("\n")}\n\n`;
    }
    const text = children(element);
    if (/^h[1-6]$/.test(tag)) return `\n\n${"#".repeat(Number(tag[1]))} ${text.trim()}\n\n`;
    if (tag === "strong" || tag === "b") return text.trim() ? `**${text.trim()}**` : text;
    if (tag === "em" || tag === "i") return text.trim() ? `*${text.trim()}*` : text;
    if (tag === "del" || tag === "s") return `~~${text.trim()}~~`;
    if (tag === "blockquote") return "\n\n" + text.trim().replace(/^/gm, "> ") + "\n\n";
    if (tag === "hr") return "\n\n---\n\n";
    if (tag === "a") {
      const href = element.getAttribute("href") ?? "";
      return /^(https?:|mailto:)/i.test(href) && !/[\s<>]/.test(href)
        ? `[${text}](<${href}>)` : text;
    }
    if (/^(p|div|section|article)$/.test(tag)) return `\n\n${text.trim()}\n\n`;
    return text;
  }
  const converted = children(root).replace(/\n[ \t]+\n/g, "\n\n").replace(/\n{3,}/g, "\n\n").trim();
  return converted || null;
}
