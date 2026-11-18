// Local-only harness: the real reader UI and API, with a generated EPUB (no user files).
import React from 'react';
import { createRoot } from 'react-dom/client';
import JSZip from 'jszip';
import Home from '../app/page';
import '../app/globals.css';
createRoot(document.getElementById('root')!).render(<Home />);
document.getElementById('load')!.onclick = async () => {
  const zip = new JSZip();
  zip.file('mimetype','application/epub+zip');
  zip.file('META-INF/container.xml','<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('book.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">qa-notes-20261016</dc:identifier><dc:title>Notas repetidas — prueba local</dc:title><dc:language>en</dc:language></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="chapter"/></spine></package>');
  zip.file('nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contenido</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">Palabras repetidas</a></li></ol></nav></body></html>');
  zip.file('chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Palabras repetidas</title></head><body><h1>Palabras repetidas</h1><p>Creative performances and performance of work; another performance later.</p><p>A second paragraph with performance.</p></body></html>');
  const transfer = new DataTransfer();
  transfer.items.add(new File([await zip.generateAsync({type:'arraybuffer'})],'qa-notes.epub',{type:'application/epub+zip'}));
  const input=document.querySelector<HTMLInputElement>('input[type="file"]')!;
  input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
};
