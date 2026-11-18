import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { NoteCard } from '../app/study-panel';
import { clipboardMarkdown } from '../app/clipboard-markdown';
import type { ReaderNote } from '../app/study-contract';
import '../app/globals.css';
import 'katex/dist/katex.min.css';

const example = String.raw`## Energía solar y factores productivos

El **100 %** del dinero paga los paneles, los cables y los sueldos ($a$), y se pagan **$0 por la radiación solar en sí misma** ($b$).

### 3. La colonización de tierras vírgenes

- **Producto ($p$):** 1 tonelada de trigo.
- **Factor escaso ($a$):** Los colonos/agricultores con sus herramientas y semillas.
- **Factor superabundante ($b$):** Las hectáreas de tierra virgen.

Si hay 49 unidades de $a$, se pueden producir 7 unidades de $p$:

\[p = \frac{49}{7} = 7\]

> Una nota puede combinar párrafos, listas y fórmulas sin perder los espacios.`;

const initial: ReaderNote = { id: 901, bookKey: 'qa-format', bookTitle: 'Prueba local', chapterKey: 'qa', chapterTitle: 'Vista real de una nota · ejemplo de prueba', kind: 'comment', front: '', back: example, anchorLabel: null, anchorCfi: null, quote: null, color: null, highlightId: null, sectionIndex: 0, createdAt: '2026-10-18', updatedAt: '2026-10-18' };

const checks: string[] = [];
const check = (label: string, condition: boolean) => checks.push(`${condition ? 'PASS' : 'FAIL'} ${label}`);
const convert = (html: string, plain = '') => clipboardMarkdown(html, plain, document) ?? plain;
check('paragraphs and headings', /## Título\n\nPrimer párrafo\.\n\nSegundo/.test(convert('<h2>Título</h2><p>Primer párrafo.</p><p>Segundo</p>')));
check('bold, italics and lists', convert('<ul><li><strong>Escaso:</strong> <em>trabajo</em></li><li>Tierra</li></ul>').includes('- **Escaso:** *trabajo*\n- Tierra'));
const math = convert('<p>Factor <span class="katex"><span class="katex-mathml"><math><semantics><mi>a</mi><annotation encoding="application/x-tex">a</annotation></semantics></math></span><span class="katex-html">DUPLICADO</span></span>.</p>');
check('math source appears once, hidden glyphs discarded', math === String.raw`Factor \(a\).`);
check('currency remains prose', convert('<p>Se pagan $0 por radiación solar.</p>').includes('$0 por radiación solar'));
check('raw Markdown stays unchanged', clipboardMarkdown('<p>Texto</p>', '**original**', document) === null);
check('HTML math source stays unchanged', convert('<p>Fórmula $\\frac{a}{b}$.</p>') === 'Fórmula $\\frac{a}{b}$.');
check('no executable or tracking content', !convert('<p>Seguro</p><script>alert(1)</script><img src="https://example.com/track" onerror="alert(1)"><a href="javascript:alert(1)">texto</a>').includes('alert'));
check('table structure preserved', convert('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>').includes('| A | B |\n| --- | --- |\n| 1 | 2 |'));
check('nested list indentation', convert('<ul><li>Primero<ul><li>Hijo</li></ul></li><li>Segundo</li></ul>').includes('  - Hijo'));
check('numbered prose does not discard rich clipboard structure', convert('<h3>3. Tierras</h3><p><strong>Factor:</strong> trabajo</p>', '3. Tierras\nFactor: trabajo').includes('### 3. Tierras\n\n**Factor:** trabajo'));

function App() {
  const [note, setNote] = useState(initial);
  const [narrow, setNarrow] = useState(false);
  return <main style={{ margin: '24px auto', padding: 16, maxWidth: narrow ? 350 : 640 }}>
    <h1 style={{ font: '600 22px sans-serif', marginBottom: 12 }}>Margen · Markdown + LaTeX</h1>
    <p style={{ marginBottom: 16 }}>Prueba local: no modifica tus notas guardadas.</p>
    <button onClick={() => setNarrow(!narrow)}>{narrow ? 'Ver ancho normal' : 'Probar ancho móvil'}</button>
    <NoteCard note={note} onSave={async (value) => { setNote(value); }} onAssistFlashcard={async (_, front, back) => ({ front, back })} onDelete={() => {}} onOpenReference={() => {}} onConvert={() => {}} onShowOrigin={() => {}} />
    <details><summary>Comprobaciones del pegado</summary><pre id="checks">{checks.join('\n')}</pre></details>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
