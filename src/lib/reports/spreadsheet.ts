import JSZip from "jszip";

export type ReportRow = Record<string, string | number | boolean | null>;

function safeText(value: unknown): string {
  const text = String(value ?? "");
  // Spreadsheet programs may evaluate CSV cells beginning with a formula marker.
  return /^[\s\uFEFF]*[=+@-]/.test(text) ? `'${text}` : text;
}

function xml(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function column(index: number): string {
  let result = "";
  for (let current = index + 1; current > 0; current = Math.floor((current - 1) / 26)) {
    result = String.fromCharCode(65 + (current - 1) % 26) + result;
  }
  return result;
}

function table(rows: ReportRow[]) {
  const data = rows.length ? rows : [{ message: "No records match these filters." }];
  const keys = [...new Set(data.flatMap((row) => Object.keys(row)))];
  return { keys, data };
}

export function reportCsv(rows: ReportRow[]): string {
  const { keys, data } = table(rows);
  const quote = (value: unknown) => `"${safeText(value).replaceAll('"', '""')}"`;
  return [keys.map(quote).join(","), ...data.map((row) => keys.map((key) => quote(row[key])).join(","))].join("\r\n") + "\r\n";
}

export async function reportXlsx(rows: ReportRow[]): Promise<Buffer> {
  const { keys, data } = table(rows);
  const cell = (value: unknown, row: number, index: number) => {
    const reference = `${column(index)}${row}`;
    if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}"><v>${value}</v></c>`;
    if (typeof value === "boolean") return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
    return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xml(safeText(value).slice(0, 32767))}</t></is></c>`;
  };
  const sheetRows = [
    `<row r="1">${keys.map((key, index) => cell(key, 1, index)).join("")}</row>`,
    ...data.map((item, index) => `<row r="${index + 2}">${keys.map((key, columnIndex) => cell(item[key], index + 2, columnIndex)).join("")}</row>`),
  ].join("");

  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>');
  zip.file("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  zip.file("xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
