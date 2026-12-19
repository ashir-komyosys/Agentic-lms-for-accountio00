import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { reportCsv, reportXlsx } from "@/lib/reports/spreadsheet";

describe("report spreadsheet exports", () => {
  it("escapes spreadsheet formulas and CSV delimiters", () => {
    const csv = reportCsv([{ name: '=HYPERLINK("bad")', note: "Line one,\nline two" }]);
    expect(csv).toContain('"\'=HYPERLINK(""bad"")"');
    expect(csv).toContain('"Line one,\nline two"');
  });

  it("creates a readable XLSX package with typed values and escaped text", async () => {
    const archive = await JSZip.loadAsync(await reportXlsx([{ name: "A&B <Learner>", score: 84, passed: true }]));
    expect(archive.file("xl/workbook.xml")).toBeTruthy();
    expect(archive.file("xl/_rels/workbook.xml.rels")).toBeTruthy();
    const sheet = await archive.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet).toContain("A&amp;B &lt;Learner&gt;");
    expect(sheet).toContain('<c r="B2"><v>84</v></c>');
    expect(sheet).toContain('<c r="C2" t="b"><v>1</v></c>');
  });
});
