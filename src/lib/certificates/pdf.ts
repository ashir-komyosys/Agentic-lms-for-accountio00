import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export type DocumentType = "CERTIFICATE" | "INTERNSHIP_LETTER";

export interface TemplateFieldLayout {
  nameX: number; // % of page width (0-100)
  nameY: number; // % from bottom (0-100)
  regX: number;
  regY: number;
  courseX: number;
  courseY: number;
  dateX: number;
  dateY: number;
  codeX: number;
  codeY: number;
  fontSize: number;
  centered: boolean;
}

export const DEFAULT_CERTIFICATE_LAYOUT: TemplateFieldLayout = {
  nameX: 50,
  nameY: 54,
  regX: 50,
  regY: 47,
  courseX: 50,
  courseY: 41,
  dateX: 25,
  dateY: 20,
  codeX: 75,
  codeY: 20,
  fontSize: 22,
  centered: true,
};

export const DEFAULT_LETTER_LAYOUT: TemplateFieldLayout = {
  nameX: 14,
  nameY: 66,
  regX: 14,
  regY: 62,
  courseX: 14,
  courseY: 57,
  dateX: 14,
  dateY: 74,
  codeX: 14,
  codeY: 12,
  fontSize: 13,
  centered: false,
};

export function resolveLayout(
  documentType: DocumentType,
  rawConfig?: Partial<TemplateFieldLayout> | null
): TemplateFieldLayout {
  const base = documentType === "INTERNSHIP_LETTER" ? DEFAULT_LETTER_LAYOUT : DEFAULT_CERTIFICATE_LAYOUT;
  const clamp = (val: unknown, fallback: number) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n : fallback;
  };
  const fs = Number(rawConfig?.fontSize);
  return {
    nameX: clamp(rawConfig?.nameX, base.nameX),
    nameY: clamp(rawConfig?.nameY, base.nameY),
    regX: clamp(rawConfig?.regX, base.regX),
    regY: clamp(rawConfig?.regY, base.regY),
    courseX: clamp(rawConfig?.courseX, base.courseX),
    courseY: clamp(rawConfig?.courseY, base.courseY),
    dateX: clamp(rawConfig?.dateX, base.dateX),
    dateY: clamp(rawConfig?.dateY, base.dateY),
    codeX: clamp(rawConfig?.codeX, base.codeX),
    codeY: clamp(rawConfig?.codeY, base.codeY),
    fontSize: Number.isFinite(fs) && fs >= 8 && fs <= 48 ? fs : base.fontSize,
    centered: typeof rawConfig?.centered === "boolean" ? rawConfig.centered : base.centered,
  };
}

export interface StampPayload {
  documentType: DocumentType;
  studentName: string;
  registrationNumber: string | null;
  courseTitle: string;
  organizationName: string | null;
  issueDate: string;
  verificationCode: string;
  durationLabel?: string;
  trainingHours?: number;
  templateBytes?: Uint8Array | null;
  templateMimeType?: string | null;
  layoutConfig?: Partial<TemplateFieldLayout> | null;
}

export async function renderStampedDocumentPdf(input: StampPayload): Promise<Uint8Array> {
  const layout = resolveLayout(input.documentType, input.layoutConfig);
  let pdf: PDFDocument;
  let page;

  if (input.templateBytes && input.templateMimeType === "application/pdf") {
    pdf = await PDFDocument.load(input.templateBytes);
    page = pdf.getPages()[0] ?? pdf.addPage([842, 595]);
  } else if (input.templateBytes && (input.templateMimeType === "image/png" || input.templateMimeType === "image/jpeg")) {
    pdf = await PDFDocument.create();
    const img =
      input.templateMimeType === "image/png"
        ? await pdf.embedPng(input.templateBytes)
        : await pdf.embedJpg(input.templateBytes);
    const dims = img.scale(1);
    const width = dims.width > 0 ? dims.width : 842;
    const height = dims.height > 0 ? dims.height : 595;
    page = pdf.addPage([width, height]);
    page.drawImage(img, { x: 0, y: 0, width, height });
  } else {
    pdf = await PDFDocument.create();
    page = pdf.addPage(input.documentType === "INTERNSHIP_LETTER" ? [595, 842] : [842, 595]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const { width, height } = page.getSize();
    page.drawRectangle({
      x: 28,
      y: 28,
      width: width - 56,
      height: height - 56,
      borderWidth: 2.5,
      borderColor: rgb(0.91, 0.31, 0.01),
    });
    page.drawText("ACCOUNTIO AI ACADEMY", {
      x: 56,
      y: height - 76,
      size: 16,
      font: bold,
      color: rgb(0.91, 0.31, 0.01),
    });
    page.drawText(
      input.documentType === "INTERNSHIP_LETTER" ? "INTERNSHIP COMPLETION LETTER" : "CERTIFICATE OF COMPLETION",
      {
        x: 56,
        y: height - 116,
        size: input.documentType === "INTERNSHIP_LETTER" ? 20 : 26,
        font: bold,
        color: rgb(0.08, 0.12, 0.19),
      }
    );
    if (input.organizationName) {
      page.drawText(`Partner Institution: ${input.organizationName}`, {
        x: 56,
        y: height - 144,
        size: 11,
        font,
        color: rgb(0.32, 0.36, 0.42),
      });
    }
  }

  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const ink = rgb(0.08, 0.12, 0.19);
  const muted = rgb(0.28, 0.33, 0.4);

  const drawField = (text: string, pctX: number, pctY: number, size: number, useBold = false, color = ink) => {
    const activeFont = useBold ? bold : font;
    const textWidth = activeFont.widthOfTextAtSize(text, size);
    const rawX = (pctX / 100) * width;
    const x = layout.centered ? Math.max(24, rawX - textWidth / 2) : Math.min(width - 24, rawX);
    const y = Math.max(20, Math.min(height - 20, (pctY / 100) * height));
    page.drawText(text, { x, y, size, font: activeFont, color });
  };

  drawField(input.studentName, layout.nameX, layout.nameY, layout.fontSize, true, ink);
  if (input.registrationNumber) {
    drawField(`Registration No: ${input.registrationNumber}`, layout.regX, layout.regY, Math.max(10, layout.fontSize - 8), false, muted);
  }
  drawField(input.courseTitle, layout.courseX, layout.courseY, Math.max(11, layout.fontSize - 6), true, ink);
  drawField(`Issued: ${input.issueDate}`, layout.dateX, layout.dateY, 11, false, muted);
  drawField(`Verification: ${input.verificationCode}`, layout.codeX, layout.codeY, 10, true, muted);

  return pdf.save();
}
