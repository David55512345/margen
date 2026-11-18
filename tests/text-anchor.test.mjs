import assert from "node:assert/strict";
import test from "node:test";
import { readTextAnchor, sameTextAnchor, uniqueQuoteOffset, noteMatchesHighlight } from "../app/text-anchor.ts";
import { mergeRows, remapNoteReferences } from "../app/vault-core.ts";

const first = { version: 1, start: { cfi: "epubcfi(/6/2!/4/2)", offset: 30 }, end: { cfi: "epubcfi(/6/2!/4/2)", offset: 41 } };
const second = { version: 1, start: { ...first.start, offset: 100 }, end: { ...first.end, offset: 111 } };
test("validate selectors without guessing or accepting malformed positions", () => {
  assert.deepEqual(readTextAnchor(first), first);
  for (const value of [null, {}, { ...first, version: 2 }, { ...first, start: { ...first.start, offset: -1 } }, { ...first, end: first.start }]) assert.equal(readTextAnchor(value), null);
  assert.equal(sameTextAnchor(first, structuredClone(first)), true);
  assert.equal(sameTextAnchor(first, second), false);
});
test("repeated text never links an independent note to the first highlight", () => {
  const highlight = { id: "h1", quote: "performance", sectionIndex: 7, textAnchor: first };
  const note = { quote: "performance", sectionIndex: 7, textAnchor: second };
  assert.equal(noteMatchesHighlight(note, highlight), false);
  assert.equal(noteMatchesHighlight({ ...note, textAnchor: null }, highlight), false);
  assert.equal(noteMatchesHighlight({ ...note, textAnchor: first }, highlight), true);
  assert.equal(noteMatchesHighlight({ ...note, highlightId: "h2" }, highlight), false);
});
test("legacy whole words distinguish performance from performances, ambiguous repeats stay unresolved", () => {
  assert.equal(uniqueQuoteOffset("creative performances; the performance of work", "performance"), 27);
  assert.equal(uniqueQuoteOffset("performance and performance", "performance"), -1);
  assert.equal(uniqueQuoteOffset("realización y realización", "realización"), -1);
});
test("folder merge and ID remapping preserve precision across old clients", () => {
  const note = { id: 1, textAnchor: second, quote: "performance", updatedAt: "2026-01-01" };
  assert.deepEqual(mergeRows([note], [{ id: 1, updatedAt: "2026-02-01" }])[0].textAnchor, second);
  assert.deepEqual(remapNoteReferences([note], { 1: 101 }, "notes")[0].textAnchor, second);
});
