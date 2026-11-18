import type { Contents, Rendition } from "epubjs";

type CfiPair = { start: string; end: string };
type PageMapper = (contents: Contents, cfiBase: string, start: number, end: number) => CfiPair;
type ScrollManager = {
  settings: { axis: string };
  isPaginated: boolean;
  mapping: { page: PageMapper };
  location: unknown;
  currentLocation: () => unknown;
  scrolledLocation: () => unknown;
};

const EXCLUDED = "script, style, .lector-highlight-note-icon, .lector-note-reference-icon";

/** Only measure text inside visible subtrees, not every word before the page. */
export function visibleScrollRanges(document: Document, start: number, end: number) {
  const body = document.body;
  if (!body || end <= start) return null;
  const probe = document.createRange();
  const walker = document.createTreeWalker(body, 1 | 4, {
    acceptNode(node) {
      if (node.nodeType === 1) {
        const element = node as Element;
        if (element.matches(EXCLUDED)) return 2;
        const rect = element.getBoundingClientRect();
        // A display:contents wrapper has no box but can have visible children.
        if (rect.height > 0 && (rect.bottom <= start || rect.top >= end)) return 2;
        return 3;
      }
      if (!node.textContent?.trim()) return 2;
      probe.selectNodeContents(node);
      const rect = probe.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > start && rect.top < end ? 1 : 2;
    },
  });
  let first: Text | null = null;
  let last: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    first ??= node as Text;
    last = node as Text;
  }
  if (!first || !last) return null;

  // Binary search within the two boundary text nodes. It also handles a very
  // long paragraph without creating a Range for every word in that paragraph.
  const boundary = (node: Text, atEnd: boolean) => {
    let low = 0;
    let high = node.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      probe.setStart(node, atEnd ? middle : 0);
      probe.setEnd(node, atEnd ? node.length : middle + 1);
      const rect = probe.getBoundingClientRect();
      if (atEnd ? rect.top < end : rect.bottom <= start) low = middle + 1;
      else high = middle;
    }
    const range = document.createRange();
    range.setStart(node, low);
    range.collapse(true);
    return range;
  };
  return { start: boundary(first, false), end: boundary(last, true) };
}

/** epub.js 0.3.x reformats the entire iframe on every scroll location query. */
export function optimizeScrollLocations(manager: ScrollManager) {
  const original = manager.currentLocation;
  manager.currentLocation = function () {
    if (this.isPaginated || this.settings.axis !== "vertical" || !this.mapping) {
      return original.call(this);
    }
    // Actual resize/font/flow changes still use epub.js's normal layout path.
    // A scroll changes only the viewport, so querying it must not reformat it.
    const mapping = this.mapping;
    const originalPage = mapping.page;
    mapping.page = (contents, cfiBase, start, end) => {
      const ranges = visibleScrollRanges(contents.document, start, end);
      return ranges ? {
        start: contents.cfiFromRange(ranges.start),
        end: contents.cfiFromRange(ranges.end),
      } : originalPage.call(mapping, contents, cfiBase, start, end);
    };
    try {
      this.location = this.scrolledLocation();
      return this.location;
    } finally {
      mapping.page = originalPage;
    }
  };
}

export async function prepareScrollLocations(rendition: Rendition) {
  await rendition.started;
  const manager = (rendition as unknown as { manager?: ScrollManager }).manager;
  if (manager && typeof manager.currentLocation === "function" && typeof manager.scrolledLocation === "function") optimizeScrollLocations(manager);
}
