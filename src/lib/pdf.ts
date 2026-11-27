import type { PdfLine } from "../../convex/lib/pdfStatement";

/**
 * Pulls the text out of a PDF, in the browser, as lines of positioned pieces. pdf.js is only downloaded
 * when someone actually picks a PDF.
 */
export async function pdfLines(file: File): Promise<PdfLine[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const lines: PdfLine[] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
      const page = await doc.getPage(p);
      const height = page.getViewport({ scale: 1 }).height;
      const content = await page.getTextContent();
      const pieces: { x: number; y: number; w: number; h: number; str: string }[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        pieces.push({ x: item.transform[4], y: height - item.transform[5], w: item.width, h: item.height || Math.abs(item.transform[3]) || 10, str: item.str });
      }
      // pieces whose baselines are within a few units of each other are one line
      pieces.sort((a, b) => a.y - b.y || a.x - b.x);
      let current: PdfLine | null = null;
      for (const piece of pieces) {
        if (!current || Math.abs(piece.y - current.y) > Math.max(2.5, piece.h * 0.35)) {
          current = { page: p, y: piece.y, items: [] };
          lines.push(current);
        }
        current.items.push({ x: piece.x, w: piece.w, h: piece.h, str: piece.str });
      }
    }
  } finally {
    await task.destroy();
  }
  for (const line of lines) line.items.sort((a, b) => a.x - b.x);
  return lines;
}
