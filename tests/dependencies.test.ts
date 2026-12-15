// F2: production dependencies must stay on versions with the known critical /
// high-severity vulnerabilities fixed. Checks the lockfile (what is actually
// installed), so a downgrade or a lost npm override fails the tests.
// The live advisory check is `npm run audit` (needs network access).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lock = JSON.parse(readFileSync("package-lock.json", "utf8")).packages as Record<string, { version: string }>;

const cmp = (a: string, b: string) => {
  const pa = a.split(/[.-]/).map(Number), pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
};
const installed = (name: string) =>
  Object.entries(lock).filter(([p]) => p === `node_modules/${name}` || p.endsWith(`/node_modules/${name}`)).map(([p, v]) => ({ path: p, version: v.version }));

const MINIMUM: Record<string, { min: string; why: string }> = {
  next: { min: "16.5.2", why: "GHSA-h694-7cp9-m8p3 (critical) and other Next.js advisories" },
  unzipper: { min: "0.12.5", why: "GHSA-2756-j7rr-9464 Zip Slip (high), via exceljs" },
  sharp: { min: "0.35.5", why: "GHSA-wq5f-xc86-pv6w libvips/librsvg (high)" },
  "source-map-js": { min: "1.2.2", why: "GHSA-68fv-2mgg-jv7q (high)" },
  uuid: { min: "11.1.1", why: "GHSA-w5hq-g745-h8pq (moderate), via exceljs" },
  glob: { min: "14.0.6", why: "glob advisories (moderate), via exceljs → archiver" },
};

for (const [name, { min, why }] of Object.entries(MINIMUM)) {
  test(`F2: every installed copy of ${name} is >= ${min} (${why})`, () => {
    const copies = installed(name);
    if (name !== "glob" && name !== "uuid") assert.ok(copies.length > 0, `${name} not found in package-lock.json`);
    for (const c of copies) assert.ok(cmp(c.version, min) >= 0, `${c.path} is ${c.version}`);
  });
}

test("F2: exceljs still reads and writes workbooks with the patched dependencies", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("S").addRow(["Rabies vaccine", 5]);
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf as any);
  assert.equal(wb2.getWorksheet("S")!.getCell("A1").value, "Rabies vaccine");
});
