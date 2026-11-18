import { memo, useMemo, type CSSProperties } from "react";
import katex from "katex";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

export type MathSegment = { text: string; display?: boolean; formula?: boolean; source?: string };

function escaped(text: string, index: number) {
  let count = 0;
  while (index > 0 && text[--index] === "\\") count++;
  return count % 2 === 1;
}

// Dollar signs also introduce prices. Be conservative with this ambiguous
// delimiter; explicit \(…\) / \[…\] remain available for arbitrary LaTeX.
function looksLikeDollarMath(body: string) {
  const withoutCommands = body
    .replace(/\\(?:text|textrm|textbf|mathrm|operatorname)\{[^{}]*\}/g, "")
    .replace(/\\[a-zA-Z]+/g, "");
  if (!/\s/.test(withoutCommands) && /^[a-zA-Z0-9_^{}+*/=.,()\[\]-]+$/.test(withoutCommands)) return true;
  const words = withoutCommands.match(/[\p{L}]{3,}/gu) ?? [];
  return words.every((word) => /^(?:sin|cos|tan|cot|sec|csc|log|ln|lim|max|min|exp|mod|det)$/i.test(word));
}

// Keep source intact; only delimited math is interpreted, never arbitrary HTML.
export function splitMath(text: string): MathSegment[] {
  const parts: MathSegment[] = [];
  let start = 0;
  let index = 0;
  while (index < text.length) {
    if (text[index] === "`" || (text.startsWith("~~~", index) && (index === 0 || text[index - 1] === "\n"))) {
      const marker = text.slice(index).match(/^(?:`+|~+)/)![0];
      const end = text.indexOf(marker, index + marker.length);
      index = end < 0 ? text.length : end + marker.length;
      continue;
    }
    const open = ["$$", "\\[", "\\(", "$"].find((marker) => text.startsWith(marker, index) && !escaped(text, index));
    if (!open) { index++; continue; }
    const close = open === "\\[" ? "\\]" : open === "\\(" ? "\\)" : open;
    const from = index + open.length;
    let end = from;
    let depth = 0;
    for (; end < text.length; end++) {
      if (escaped(text, end)) continue;
      if (depth === 0 && text.startsWith(close, end)) break;
      if (text[end] === "{") depth++;
      else if (text[end] === "}") depth = Math.max(0, depth - 1);
      if (open === "$" && text[end] === "\n") break;
    }
    const body = text.slice(from, end);
    if (end >= text.length || !text.startsWith(close, end) || !body.trim() || (open === "$" && (/^\s|\s$/.test(body) || /\d/.test(text[end + 1] ?? "") || !looksLikeDollarMath(body)))) {
      index += open.length;
      continue;
    }
    if (index > start) parts.push({ text: text.slice(start, index) });
    parts.push({ text: body, source: text.slice(index, end + close.length), formula: true, display: open === "$$" || open === "\\[" });
    index = end + close.length;
    start = index;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return parts;
}

function Formula({ part }: { part: MathSegment }) {
  try {
    if (part.text.length > 8000) throw new Error("Formula too long");
    const html = katex.renderToString(part.text, {
      displayMode: Boolean(part.display), throwOnError: true, trust: false,
      strict: "ignore", maxExpand: 1000, maxSize: 20, output: "htmlAndMathml",
    });
    return <span className={part.display ? "math-block" : "math-inline"} dangerouslySetInnerHTML={{ __html: html }} />;
  } catch {
    return <span className="math-invalid" title="Revisa la sintaxis LaTeX de esta fórmula">{part.source}</span>;
  }
}

// Phrasing elements keep this renderer valid inside existing note paragraphs,
// headings and card buttons. CSS/ARIA provide the Markdown block structure.
const blocks: Components = {
  p: ({ children }) => <span className="rich-paragraph">{children}</span>,
  h1: ({ children }) => <span role="heading" aria-level={1} className="rich-heading rich-h1">{children}</span>,
  h2: ({ children }) => <span role="heading" aria-level={2} className="rich-heading rich-h2">{children}</span>,
  h3: ({ children }) => <span role="heading" aria-level={3} className="rich-heading">{children}</span>,
  h4: ({ children }) => <span role="heading" aria-level={4} className="rich-heading">{children}</span>,
  h5: ({ children }) => <span role="heading" aria-level={5} className="rich-heading">{children}</span>,
  h6: ({ children }) => <span role="heading" aria-level={6} className="rich-heading">{children}</span>,
  ul: ({ children }) => <span role="list" className="rich-list rich-unordered">{children}</span>,
  ol: ({ children, start }) => <span role="list" className="rich-list rich-ordered" style={{ counterReset: `rich-item ${Math.max(0, (Number(start) || 1) - 1)}` } as CSSProperties}>{children}</span>,
  li: ({ children }) => <span role="listitem" className="rich-item">{children}</span>,
  blockquote: ({ children }) => <span className="rich-quote">{children}</span>,
  pre: ({ children }) => <span className="rich-pre">{children}</span>,
  hr: () => <span role="separator" className="rich-rule" />,
  table: ({ children }) => <span className="rich-table-scroll"><span role="table" className="rich-table">{children}</span></span>,
  thead: ({ children }) => <span role="rowgroup" className="rich-thead">{children}</span>,
  tbody: ({ children }) => <span role="rowgroup" className="rich-tbody">{children}</span>,
  tr: ({ children }) => <span role="row" className="rich-row">{children}</span>,
  th: ({ children }) => <span role="columnheader" className="rich-cell rich-th">{children}</span>,
  td: ({ children }) => <span role="cell" className="rich-cell">{children}</span>,
  // Do not fetch images or reproduce clipboard styles/HTML. Links retain the
  // renderer's default safe URL policy; no raw-HTML plugin is enabled.
  img: ({ alt }) => <span className="rich-image-label">{alt ? `[Imagen: ${alt}]` : "[Imagen]"}</span>,
  a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
};

export const MathText = memo(function MathText({ text }: { text: string }) {
  const prepared = useMemo(() => {
    let prefix = "MARGEN_FORMULA_";
    while (text.includes(prefix)) prefix += "_";
    const formulas = new Map<string, MathSegment>();
    const markdown = splitMath(text).map((part) => {
      if (!part.formula) return part.text;
      const token = `${prefix}${formulas.size}`;
      formulas.set(token, part);
      // Code tokens protect LaTeX backslashes, underscores and asterisks from
      // Markdown parsing without interpreting user-provided HTML.
      return `\`${token}\``;
    }).join("");
    return { markdown, formulas };
  }, [text]);
  return <span className="math-text"><Markdown remarkPlugins={[remarkGfm]} components={{ ...blocks,
    code: ({ children }) => {
      const part = prepared.formulas.get(String(children));
      return part ? <Formula part={part} /> : <code className="rich-code">{children}</code>;
    },
  }}>{prepared.markdown}</Markdown></span>;
});

export function MathPreview({ text }: { text: string }) {
  if (!splitMath(text).some((part) => part.formula) && !/(?:^|\n)\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```|\|)|\*\*[^*]+\*\*|\[[^\]]+\]\(/.test(text)) return null;
  return <div className="math-preview"><small>Vista previa · Markdown + LaTeX</small><MathText text={text} /></div>;
}
