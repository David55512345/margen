import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const source = await readFile(new URL("../app/math-text.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
  .replace(/from "(react\/jsx-runtime|react|katex|react-markdown|remark-gfm)"/g, (_, specifier) => `from ${JSON.stringify(import.meta.resolve(specifier))}`);
const { MathText, MathPreview, splitMath } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const render = (text) => renderToStaticMarkup(React.createElement(MathText, { text }));

test("inline, display, fractions, integrals and all four delimiters", () => {
  const text = String.raw`Texto $x^2$ y \(\frac{a}{b}\). $$\int_0^1 x\,dx$$ y \[\sqrt{2}\]`;
  assert.equal(splitMath(text).filter((part) => part.formula).length, 4);
  const html = render(text);
  assert.match(html, /katex-mathml/);
  assert.equal((html.match(/class="math-block"/g) ?? []).length, 2);
  assert.match(html, /Texto/);
});
test("ordinary text, money, code, escaped and unclosed delimiters remain literal", () => {
  for (const text of ["Precio $5 y $10", "Texto sin fórmulas", String.raw`\$x$`, "$x sin cerrar", "`$x$`", "```\n$$x$$\n```", "$\nx$"]) {
    assert.equal(splitMath(text).some((part) => part.formula), false, text);
  }
});
test("escaped dollars and braces inside math are not closing delimiters", () => {
  assert.equal(splitMath(String.raw`$\text{precio \$5} + x$`).filter((part) => part.formula).length, 1);
});
test("malformed math keeps its original source and never crashes", () => {
  const html = render(String.raw`\(\badcommand{x}\)`);
  assert.match(html, /math-invalid/);
  assert.match(html, /\\\(\\badcommand/);
  assert.match(render("$" + "x".repeat(8001) + "$"), /math-invalid/);
});
test("user HTML and untrusted LaTeX cannot inject executable HTML or URLs", () => {
  const html = render(String.raw`<script>alert(1)</script> $\href{javascript:alert(1)}{click}$ $\includegraphics{https://example.com/track}$`);
  assert.doesNotMatch(html, /<script|<img|href="javascript:/);
  assert.match(html, /&lt;script&gt;/);
});
test("preview appears only when delimited math is present", () => {
  assert.equal(renderToStaticMarkup(React.createElement(MathPreview, { text: "nota normal" })), "");
  assert.match(renderToStaticMarkup(React.createElement(MathPreview, { text: "$x^2$" })), /Vista previa/);
});

test("currency before variables cannot swallow Spanish prose as a formula", () => {
  const text = "Se pagan $0 por la radiación solar en sí misma ($b$).\n\n3. **La colonización de tierras vírgenes**\n\n- **Producto ($p$):** 1 tonelada de trigo.\n- **Factor escaso ($a$):** Los colonos con sus herramientas.";
  assert.deepEqual(splitMath(text).filter((part) => part.formula).map((part) => part.text), ["b", "p", "a"]);
  const html = render(text);
  assert.match(html, /\$0 por la radiación solar en sí misma/);
  assert.match(html, /role="list"/);
  assert.match(html, /<strong>/);
  assert.match(html, /Los colonos con sus herramientas/);
  for (const text of ["$5 por persona y $10 por familia, con $a$", "Costo $0 por radiación solar ($b$).", "100 % y $0, con $a$ o $b$."]) {
    assert.ok(splitMath(text).filter((part) => part.formula).every((part) => /^[ab]$/.test(part.text)), text);
  }
});

test("Markdown structure, nested lists, tables, quotes and code coexist with math", () => {
  const html = render(String.raw`### Factores de producción

**Escaso:** $a$ y *abundante:* $b$.

3. Primer caso
   - Subcaso con \(\frac{a}{b}\)
4. Segundo caso

> Una cita.

| Variable | Cantidad |
| --- | --- |
| $a$ | 49 |

\`\`\`txt
$0 is not math; <script>code</script>
\`\`\``.replaceAll("\\`", "`"));
  assert.match(html, /aria-level="3"/);
  assert.match(html, /counter-reset:rich-item 2/);
  assert.match(html, /rich-quote/);
  assert.match(html, /role="table"/);
  assert.match(html, /rich-pre/);
  assert.match(html, /&lt;script&gt;code&lt;\/script&gt;/);
  assert.match(html, /katex/);
});

test("Markdown preview appears for lists and bold, without requiring a formula", () => {
  assert.match(renderToStaticMarkup(React.createElement(MathPreview, { text: "- **Una nota**\n- Otra nota" })), /Markdown \+ LaTeX/);
});

test("Markdown cannot execute pasted HTML, dangerous links or remote images", () => {
  const html = render('[clic](javascript:alert%281%29) ![imagen](https://example.com/track.png) <iframe src="https://example.com"></iframe>');
  assert.doesNotMatch(html, /<iframe|<img|href="javascript:/);
  assert.match(html, /Imagen: imagen/);
});
