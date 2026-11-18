/** Offsets in the original block's whitespace-normalized text, not its decorated DOM. */
export type TextAnchor = {
  version: 1;
  start: { cfi: string; offset: number };
  end: { cfi: string; offset: number };
};

export function readTextAnchor(value: unknown): TextAnchor | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as TextAnchor;
  const valid = (point: TextAnchor["start"]) => point && typeof point.cfi === "string"
    && point.cfi.startsWith("epubcfi(") && point.cfi.length <= 2000
    && Number.isSafeInteger(point.offset) && point.offset >= 0;
  if (candidate.version !== 1 || !valid(candidate.start) || !valid(candidate.end)) return null;
  if (candidate.start.cfi === candidate.end.cfi && candidate.end.offset <= candidate.start.offset) return null;
  return { version: 1, start: { ...candidate.start }, end: { ...candidate.end } };
}

export function sameTextAnchor(left: unknown, right: unknown) {
  const a = readTextAnchor(left);
  const b = readTextAnchor(right);
  return Boolean(a && b && a.start.cfi === b.start.cfi && a.start.offset === b.start.offset
    && a.end.cfi === b.end.cfi && a.end.offset === b.end.offset);
}

export function normalizeAnchorText(value: string | null | undefined) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

const EXCLUDED = "script, style, noscript, .lector-highlight-note-icon, .lector-note-reference-icon";
type TextPosition = { node: Text; offset: number };

/** Ignore injected controls, but include text inside highlights and sentence spans. */
function textMap(root: Node, selection?: Range) {
  const document = root.ownerDocument!;
  const positions: TextPosition[] = [];
  let text = "";
  let whitespace = false;
  const walker = document.createTreeWalker(root, 4, {
    acceptNode: (node) => node.parentElement?.closest(EXCLUDED) ? 2 : 1,
  });
  let node = (root.nodeType === 3 ? root : walker.nextNode()) as Text | null;
  while (node) {
    let start = 0;
    let end = node.data.length;
    if (selection) {
      // Compare node boundaries, then binary-search only partially selected nodes.
      const boundary = (after: boolean) => {
        let low = 0;
        let high = node!.data.length;
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          const side = selection.comparePoint(node!, after ? mid + 1 : mid);
          if (after ? side <= 0 : side < 0) low = mid + 1;
          else high = mid;
        }
        return low;
      };
      start = boundary(false);
      end = boundary(true);
    }
    if (!node.parentElement?.closest(EXCLUDED)) {
      for (let offset = start; offset < end; offset++) {
        const character = node.data[offset];
        const nextWhitespace = /\s/.test(character);
        if (!nextWhitespace || (!whitespace && text.length)) {
          text += nextWhitespace ? " " : character;
          positions.push({ node, offset });
        }
        whitespace = nextWhitespace;
      }
    }
    node = walker.nextNode() as Text | null;
  }
  if (text.endsWith(" ")) { text = text.slice(0, -1); positions.pop(); }
  return { text, positions };
}

export function captureTextAnchor(document: Document, selection: Range): TextAnchor | null {
  if (selection.collapsed || selection.startContainer.ownerDocument !== document) return null;
  const selected = textMap(selection.commonAncestorContainer, selection);
  const first = selected.positions[0];
  const last = selected.positions.at(-1);
  if (!first || !last) return null;
  const startBlock = first.node.parentElement?.closest<HTMLElement>("[data-lector-cfi]");
  const endBlock = last.node.parentElement?.closest<HTMLElement>("[data-lector-cfi]");
  if (!startBlock?.dataset.lectorCfi || !endBlock?.dataset.lectorCfi) return null;
  const startMap = textMap(startBlock);
  const endMap = startBlock === endBlock ? startMap : textMap(endBlock);
  const start = startMap.positions.findIndex((p) => p.node === first.node && p.offset === first.offset);
  const end = endMap.positions.findIndex((p) => p.node === last.node && p.offset === last.offset);
  if (start < 0 || end < 0) return null;
  return readTextAnchor({ version: 1,
    start: { cfi: startBlock.dataset.lectorCfi, offset: start },
    end: { cfi: endBlock.dataset.lectorCfi, offset: end + 1 },
  });
}

function rangeBetween(document: Document, start?: TextPosition, end?: TextPosition) {
  if (!start || !end) return null;
  const range = document.createRange();
  try {
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset + 1);
  } catch { return null; }
  return range.collapsed ? null : range;
}

/** A legacy "performance" must not prefer the substring in "performances". */
export function uniqueQuoteOffset(text: string, quote: string) {
  const matches: number[] = [];
  const wholeWords: number[] = [];
  const word = (value: string) => /[\p{L}\p{N}_]/u.test(value);
  for (let index = text.indexOf(quote); index >= 0; index = text.indexOf(quote, index + 1)) {
    matches.push(index);
    if ((!word(quote[0]) || !word(text[index - 1] ?? ""))
      && (!word(quote.at(-1)!) || !word(text[index + quote.length] ?? ""))) wholeWords.push(index);
  }
  if (wholeWords.length === 1) return wholeWords[0];
  return matches.length === 1 ? matches[0] : -1;
}

export function resolveAnnotationRange(document: Document, reference: {
  textAnchor?: TextAnchor | null; quote?: string | null; anchorCfi?: string | null;
}) {
  const quote = normalizeAnchorText(reference.quote);
  if (!quote || !document.body) return null;
  const blocks = Array.from(document.querySelectorAll<HTMLElement>("[data-lector-cfi]"));
  const findBlock = (cfi: string) => blocks.find((block) => block.dataset.lectorCfi === cfi);
  if (reference.textAnchor) {
    const anchor = readTextAnchor(reference.textAnchor);
    if (!anchor) return null;
    const startBlock = findBlock(anchor.start.cfi);
    const endBlock = findBlock(anchor.end.cfi);
    if (!startBlock || !endBlock) return null;
    const startMap = textMap(startBlock);
    const endMap = startBlock === endBlock ? startMap : textMap(endBlock);
    const range = rangeBetween(document, startMap.positions[anchor.start.offset], endMap.positions[anchor.end.offset - 1]);
    // Never silently relocate a stale/invalid position to the first matching word.
    return range && textMap(range.commonAncestorContainer, range).text === quote ? range : null;
  }
  // Old records lack offsets. Resolve only an unambiguous quote; keep the note
  // intact if its original occurrence cannot be recovered from the saved data.
  const block = reference.anchorCfi ? findBlock(reference.anchorCfi) : null;
  let map = textMap(block ?? document.body);
  // A legacy selection may span more than its first block.
  if (block && !map.text.includes(quote)) map = textMap(document.body);
  const start = uniqueQuoteOffset(map.text, quote);
  if (start < 0) return null;
  return rangeBetween(document, map.positions[start], map.positions[start + quote.length - 1]);
}

export function noteMatchesHighlight(
  note: { highlightId?: string | null; sectionIndex: number | null; quote?: string | null; textAnchor?: TextAnchor | null },
  highlight: { id: string; sectionIndex: number; quote: string; textAnchor?: TextAnchor | null },
) {
  if (note.sectionIndex !== highlight.sectionIndex) return false;
  if (note.highlightId) return note.highlightId === highlight.id;
  return normalizeAnchorText(note.quote) === normalizeAnchorText(highlight.quote)
    && sameTextAnchor(note.textAnchor, highlight.textAnchor);
}
