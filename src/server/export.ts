import "server-only";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { buildPdf } from "./pdf";
import type { Col } from "./reports";
import { fmtDate, fmtDateTime } from "@/lib/format";

export interface Table { title: string; subtitle?: string; columns: Col[]; rows: any[] }

const isNumeric = (c: Col) => ["int", "num", "money", "pct"].includes(c.type ?? "text");

export function display(c: Col, v: any): string {
  if (v == null || v === "") return "";
  switch (c.type) {
    case "money": return Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "num": return String(Math.round(Number(v) * 100) / 100);
    case "int": return String(Math.round(Number(v)));
    case "pct": return (Math.round(Number(v) * 10) / 10).toFixed(1) + "%";
    case "date": return fmtDate(v);
    case "datetime": return fmtDateTime(v);
    default: return String(v);
  }
}

export function totalsOf(t: Table): Record<string, number> | null {
  const cols = t.columns.filter((c) => c.total);
  if (!cols.length || !t.rows.length) return null;
  const out: Record<string, number> = {};
  for (const c of cols) out[c.key] = Math.round(t.rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0) * 100) / 100;
  return out;
}

export async function toXlsx(tables: Table[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "VETYCOS Cloud";
  wb.created = new Date();
  const used = new Set<string>();
  for (const t of tables) {
    let name = t.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
    while (used.has(name)) name = name.slice(0, 28) + "_" + used.size;
    used.add(name);
    const ws = wb.addWorksheet(name);
    let r = 1;
    ws.getCell(r, 1).value = t.title; ws.getCell(r, 1).font = { bold: true, size: 14 }; r++;
    if (t.subtitle) { ws.getCell(r, 1).value = t.subtitle; ws.getCell(r, 1).font = { color: { argb: "FF64748B" } }; r++; }
    r++;
    const headerRow = ws.getRow(r);
    t.columns.forEach((c, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = c.header; cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2445" } };
    });
    ws.views = [{ state: "frozen", ySplit: r }];
    r++;
    for (const row of t.rows) {
      const xr = ws.getRow(r++);
      t.columns.forEach((c, i) => {
        const v = row[c.key];
        const cell = xr.getCell(i + 1);
        if (v == null) return;
        if (isNumeric(c)) { cell.value = Number(v); cell.numFmt = c.type === "money" ? "#,##0.00" : c.type === "pct" ? "0.0" : c.type === "int" ? "0" : "0.##"; }
        else if (c.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) { const [y, m, d] = String(v).split("-").map(Number); cell.value = new Date(Date.UTC(y, m - 1, d)); cell.numFmt = "dd-mmm-yyyy"; }
        else if (c.type === "datetime") cell.value = fmtDateTime(v);
        else cell.value = typeof v === "object" ? JSON.stringify(v) : String(v);
      });
    }
    const tot = totalsOf(t);
    if (tot) {
      const xr = ws.getRow(r);
      xr.getCell(1).value = "Total"; xr.font = { bold: true };
      t.columns.forEach((c, i) => { if (c.key in tot) { xr.getCell(i + 1).value = tot[c.key]; xr.getCell(i + 1).numFmt = c.type === "money" ? "#,##0.00" : "0.##"; } });
    }
    t.columns.forEach((c, i) => {
      const len = Math.max(c.header.length, ...t.rows.slice(0, 200).map((row) => display(c, row[c.key]).length));
      ws.getColumn(i + 1).width = Math.min(50, Math.max(9, len + 2));
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toCsv(t: Table): string {
  const data = t.rows.map((row) => Object.fromEntries(t.columns.map((c) => [c.header, row[c.key] == null ? "" : isNumeric(c) ? row[c.key] : display(c, row[c.key])])));
  return "﻿" + Papa.unparse({ fields: t.columns.map((c) => c.header), data: data.map((d) => t.columns.map((c) => (d as any)[c.header])) });
}

export async function toPdf(t: Table, clinicName: string): Promise<Uint8Array> {
  const tot = totalsOf(t);
  const widthOf = (c: Col) => c.width ?? (isNumeric(c) ? 70 : c.type === "date" ? 72 : 110);
  return buildPdf({
    title: t.title,
    brand: clinicName,
    headerLeft: t.subtitle ? [t.subtitle] : [],
    headerRight: [`Generated ${fmtDateTime(new Date())}`],
    columns: t.columns.map((c) => ({ header: c.header, width: widthOf(c), align: isNumeric(c) ? "right" : "left" })),
    rows: t.rows.map((row) => t.columns.map((c) => display(c, row[c.key]))),
    totals: tot ? t.columns.filter((c) => c.key in tot).map((c) => [c.header, display(c, tot[c.key])] as [string, string]) : undefined,
    footer: [`${t.rows.length} row(s). Confidential clinic data.`],
    landscape: t.columns.length > 6,
  });
}
