// Keep multipart overhead and base64 expansion within the default hosted request limit.
export const hosted = process.env.NEXT_PUBLIC_ACCOUNTIO_HOSTED === "true";
export const courseworkLimitMb = 3;
export const resourceLimitMb = 4;

export function exceedsCourseworkLimit(files: { sizeBytes: number }[], enforce = hosted) {
  return enforce && files.reduce((sum, f) => sum + f.sizeBytes, 0) > courseworkLimitMb * 1024 * 1024;
}
