import assert from "node:assert/strict";
import test from "node:test";
import { optimizeScrollLocations, visibleScrollRanges } from "../app/reader-scroll.ts";

function documentFixture(count = 4000) {
  let reads = 0;
  const rect = (top, bottom) => ({ top, bottom, height: bottom - top });
  const children = Array.from({ length: count }, (_, index) => {
    const text = { nodeType: 3, textContent: "x".repeat(200), length: 200, index, top: index * 60 };
    return { nodeType: 1, matches: () => false, children: [text], getBoundingClientRect: () => rect(text.top, text.top + 40) };
  });
  const document = {
    body: { children },
    createTreeWalker(root, _mask, filter) {
      function* visit(parent) {
        for (const child of parent.children || []) {
          const decision = filter.acceptNode(child);
          if (decision === 1) yield child;
          if (decision !== 2) yield* visit(child);
        }
      }
      const nodes = visit(root);
      return { nextNode: () => nodes.next().value ?? null };
    },
    createRange() {
      return {
        startContainer: null, startOffset: 0, endOffset: 0,
        selectNodeContents(node) { this.startContainer = node; this.startOffset = 0; this.endOffset = node.length; },
        setStart(node, offset) { this.startContainer = node; this.startOffset = offset; },
        setEnd(_node, offset) { this.endOffset = offset; },
        collapse() { this.endOffset = this.startOffset; },
        getBoundingClientRect() {
          reads++;
          const node = this.startContainer;
          return rect(node.top + Math.floor(this.startOffset / 100) * 20, node.top + (Math.floor((this.endOffset - 1) / 100) + 1) * 20);
        },
      };
    },
  };
  return { document, children, reads: () => reads };
}

test("deep scroll measures only visible text, independent of preceding paragraphs", () => {
  for (const index of [0, 1000, 3998]) {
    const fixture = documentFixture();
    const ranges = visibleScrollRanges(fixture.document, index * 60 + 20, index * 60 + 80);
    assert.equal(ranges.start.startContainer.index, index);
    assert.equal(ranges.start.startOffset, 100);
    assert.equal(ranges.end.startContainer.index, index + 1);
    assert.equal(ranges.end.startOffset, 100);
    assert.ok(fixture.reads() < 25, `expensive text measurements: ${fixture.reads()}`);
  }
});

test("annotation controls are excluded, blank viewports have a safe fallback", () => {
  const { document, children } = documentFixture(2);
  children[0].matches = () => true;
  assert.equal(visibleScrollRanges(document, 0, 80).start.startContainer.index, 1);
  assert.equal(visibleScrollRanges(document, 45, 55), null);
  assert.equal(visibleScrollRanges(document, 80, 20), null);
});

test("scroll queries do not reformat; pagination and horizontal layouts retain epub.js behavior", () => {
  let layouts = 0;
  let fallback = 0;
  const { document } = documentFixture(2);
  const contents = { document, cfiFromRange: (range) => `${range.startContainer.index}:${range.startOffset}` };
  const originalPage = () => { fallback++; return { start: "fallback", end: "fallback" }; };
  const manager = {
    settings: { axis: "vertical" }, isPaginated: false, mapping: { page: originalPage },
    currentLocation() { layouts++; return "original"; },
    scrolledLocation() { return this.mapping.page(contents, "base", 20, 80); },
  };
  optimizeScrollLocations(manager);
  for (let i = 0; i < 100; i++) assert.deepEqual(manager.currentLocation(), { start: "0:100", end: "1:100" });
  assert.equal(layouts, 0);
  assert.equal(fallback, 0);
  assert.equal(manager.mapping.page, originalPage);
  manager.isPaginated = true;
  assert.equal(manager.currentLocation(), "original");
  manager.isPaginated = false;
  manager.settings.axis = "horizontal";
  assert.equal(manager.currentLocation(), "original");
  assert.equal(layouts, 2);
});

test("mapping is restored after failures and layout-driven replacement is respected", () => {
  const manager = {
    settings: { axis: "vertical" }, isPaginated: false,
    mapping: { page: () => "old" }, currentLocation() {},
    scrolledLocation() { throw Error("unloaded iframe"); },
  };
  optimizeScrollLocations(manager);
  const newPage = () => "new";
  manager.mapping = { page: newPage };
  assert.throws(() => manager.currentLocation(), /unloaded iframe/);
  assert.equal(manager.mapping.page, newPage);
  manager.scrolledLocation = function () { return this.mapping.page({ document: { body: null } }, "base", 0, 100); };
  assert.equal(manager.currentLocation(), "new");
});
