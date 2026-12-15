import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// Standard PDF fonts only cover WinAnsi; replace characters they cannot draw.
export function ascii(s: unknown): string {
  return String(s ?? "")
    .replace(/₹/g, "Rs.").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/·/g, "-")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");
}

export interface PdfColumn { header: string; width: number; align?: "left" | "right" }
export interface PdfDocSpec {
  title: string;
  brand?: string;
  headerLeft?: string[];
  headerRight?: string[];
  blocks?: { title: string; lines: string[] }[];
  columns: PdfColumn[];
  rows: (string | number)[][];
  totals?: [string, string][];
  footer?: string[];
  landscape?: boolean;
}

const NAVY = rgb(0.06, 0.14, 0.27), TEAL = rgb(0.05, 0.52, 0.47), GREY = rgb(0.4, 0.45, 0.5), LINE = rgb(0.85, 0.88, 0.92);

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of ascii(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const t = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(t, size) <= width) line = t;
      else {
        if (line) out.push(line);
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
          let k = w.length;
          while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > width) k--;
          out.push(w.slice(0, k));
          w = w.slice(k);
        }
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

/** Builds an A4 PDF: branded header, info blocks, a table that paginates, totals and footer. */
export async function buildPdf(spec: PdfDocSpec): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = spec.landscape ? [842, 595] : [595, 842];
  const M = 36;
  const totalW = spec.columns.reduce((s, c) => s + c.width, 0);
  const scale = (W - 2 * M) / totalW;
  const cols = spec.columns.map((c) => ({ ...c, width: c.width * scale }));
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const text = (p: PDFPage, s: string, x: number, yy: number, size = 9, f = font, color = rgb(0.1, 0.12, 0.16)) => p.drawText(ascii(s), { x, y: yy, size, font: f, color });

  const header = () => {
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: TEAL });
    text(page, spec.brand ?? "VETYCOS", M, y - 14, 18, bold, NAVY);
    text(page, spec.title, W - M - bold.widthOfTextAtSize(ascii(spec.title), 13), y - 12, 13, bold, NAVY);
    y -= 26;
    const left = spec.headerLeft ?? [], right = spec.headerRight ?? [];
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      if (left[i]) text(page, left[i], M, y - 10, 8.5, font, GREY);
      if (right[i]) text(page, right[i], W - M - font.widthOfTextAtSize(ascii(right[i]), 8.5), y - 10, 8.5, font, GREY);
      y -= 11;
    }
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: LINE });
    y -= 10;
  };
  const tableHeader = () => {
    page.drawRectangle({ x: M, y: y - 14, width: W - 2 * M, height: 16, color: rgb(0.94, 0.96, 0.98) });
    let x = M;
    for (const c of cols) {
      const w = bold.widthOfTextAtSize(ascii(c.header), 8);
      text(page, c.header, c.align === "right" ? x + c.width - w - 4 : x + 4, y - 10, 8, bold, NAVY);
      x += c.width;
    }
    y -= 20;
  };
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
    text(page, `${spec.brand ?? "VETYCOS"} - ${spec.title} (continued)`, M, y - 10, 9, bold, GREY);
    y -= 24;
    tableHeader();
  };

  header();
  if (spec.blocks?.length) {
    const bw = (W - 2 * M) / spec.blocks.length;
    let maxH = 0;
    spec.blocks.forEach((b, i) => {
      let yy = y;
      text(page, b.title.toUpperCase(), M + i * bw, yy - 8, 7.5, bold, TEAL);
      yy -= 12;
      for (const l of b.lines) for (const wl of wrap(l, font, 9, bw - 10)) { text(page, wl, M + i * bw, yy - 9, 9); yy -= 11.5; }
      maxH = Math.max(maxH, y - yy);
    });
    y -= maxH + 8;
  }
  tableHeader();
  for (const row of spec.rows) {
    const cells = cols.map((c, i) => wrap(String(row[i] ?? ""), font, 8.5, c.width - 8));
    const h = Math.max(...cells.map((c) => c.length)) * 11 + 4;
    if (y - h < M + 40) newPage();
    let x = M;
    cols.forEach((c, i) => {
      cells[i].forEach((ln, k) => {
        const w = font.widthOfTextAtSize(ln, 8.5);
        text(page, ln, c.align === "right" ? x + c.width - w - 4 : x + 4, y - 9 - k * 11, 8.5);
      });
      x += c.width;
    });
    y -= h;
    page.drawLine({ start: { x: M, y: y + 1 }, end: { x: W - M, y: y + 1 }, thickness: 0.5, color: LINE });
  }
  if (spec.totals?.length) {
    y -= 6;
    for (const [k, v] of spec.totals) {
      if (y < M + 30) newPage();
      const big = k.toUpperCase().startsWith("TOTAL") || k.toUpperCase().startsWith("BALANCE");
      const f = big ? bold : font, s = big ? 10.5 : 9;
      text(page, k, W - M - 200, y - 10, s, f);
      text(page, v, W - M - f.widthOfTextAtSize(ascii(v), s) - 4, y - 10, s, f);
      y -= big ? 15 : 12.5;
    }
  }
  if (spec.footer?.length) {
    y -= 14;
    for (const l of spec.footer) for (const wl of wrap(l, font, 8, W - 2 * M)) {
      if (y < M) { page = doc.addPage([W, H]); y = H - M; }
      text(page, wl, M, y - 8, 8, font, GREY); y -= 10;
    }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => text(p, `Page ${i + 1} of ${pages.length}`, W - M - 60, 18, 7.5, font, GREY));
  return doc.save();
}
