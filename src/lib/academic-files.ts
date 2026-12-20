export const extensions: Record<string, { mime: string; preview: boolean }> = {
  pdf: { mime: "application/pdf", preview: true }, docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", preview: false }, pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", preview: false },
  png: { mime: "image/png", preview: true }, jpg: { mime: "image/jpeg", preview: true }, jpeg: { mime: "image/jpeg", preview: true }, webp: { mime: "image/webp", preview: true }, gif: { mime: "image/gif", preview: true },
  mp4: { mime: "video/mp4", preview: true }, webm: { mime: "video/webm", preview: true }, mp3: { mime: "audio/mpeg", preview: true }, wav: { mime: "audio/wav", preview: true },
  csv: { mime: "text/csv", preview: true }, xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", preview: false }, json: { mime: "application/json", preview: true }, zip: { mime: "application/zip", preview: false },
  py: { mime: "text/x-python", preview: true }, ipynb: { mime: "application/x-ipynb+json", preview: true }, txt: { mime: "text/plain", preview: true }, md: { mime: "text/markdown", preview: true },
};

export function contentMatchesExtension(extension: string, bytes: Buffer) {
  if (extension === "pdf") return bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
  if (["docx", "pptx", "xlsx", "zip"].includes(extension)) return bytes.subarray(0, 2).equals(Buffer.from("PK"));
  if (extension === "png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (extension === "jpg" || extension === "jpeg") return bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (extension === "gif") return ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"));
  if (extension === "webp") return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  if (extension === "mp4") return bytes.subarray(4, 8).toString("ascii") === "ftyp";
  if (extension === "wav") return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WAVE";
  if (extension === "webm") return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (extension === "mp3") return bytes.subarray(0, 3).toString("ascii") === "ID3" || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (["json", "ipynb"].includes(extension)) { try { JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); return true; } catch { return false; } }
  if (["csv", "py", "txt", "md"].includes(extension)) { try { return !new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\u0000"); } catch { return false; } }
  return true;
}
