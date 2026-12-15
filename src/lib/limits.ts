// Upload limits and validation shared by the browser forms and the server.
//
// Vercel Functions accept a request body of at most 4.5 MB. A file sent with
// a Server Action travels in a multipart body together with the other form
// fields, so a single file must stay comfortably below that: 4 MB (4,000,000
// bytes) per file, leaving 450 KB for multipart overhead and form fields.
// Next.js' Server Action body limit is set to 4,450,000 bytes in
// next.config.js (still under Vercel's 4,500,000), so an oversized request is
// rejected by Next.js before Vercel cuts it off.

export const MAX_UPLOAD_BYTES = 4_000_000;
export const MAX_UPLOAD_LABEL = "4 MB";
export const SERVER_ACTION_BODY_LIMIT = 4_450_000; // must match next.config.js
export const VERCEL_MAX_BODY_BYTES = 4_500_000;

export type UploadKind = "document" | "import";

export const DOCUMENT_TYPES: Record<string, string> = {
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
  "image/heic": "HEIC",
  "image/heif": "HEIC",
  "application/pdf": "PDF",
};

export const ACCEPT = {
  document: "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,application/pdf,.heic,.heif",
  import: ".xlsx,.csv,.txt",
};

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** Detects the real type of a file from its first bytes (null = not an allowed document type). */
export function sniffDocument(head: Uint8Array): string | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (ascii(head, 0, 6) === "GIF87a" || ascii(head, 0, 6) === "GIF89a") return "image/gif";
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP") return "image/webp";
  if (ascii(head, 0, 5) === "%PDF-") return "application/pdf";
  if (ascii(head, 4, 8) === "ftyp" && ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis"].includes(ascii(head, 8, 12)))
    return "image/heic";
  return null;
}

/**
 * Validates an upload. `head` is the first bytes of the file (at least 16;
 * the browser can skip this check by passing null). Returns an error message
 * or null when the file is acceptable.
 */
export function checkUpload(
  kind: UploadKind,
  file: { name: string; size: number; type: string },
  head: Uint8Array | null
): string | null {
  if (!file || file.size === 0) return "Choose a file to upload.";
  if (file.size > MAX_UPLOAD_BYTES)
    return `File is ${(file.size / 1_000_000).toFixed(1)} MB; the limit is ${MAX_UPLOAD_LABEL}.` +
      (kind === "import" ? " Split it into smaller files." : " Please compress or scan it at a lower resolution.");
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (kind === "document") {
    const declaredOk = file.type in DOCUMENT_TYPES || (!file.type && ["heic", "heif"].includes(ext));
    if (!declaredOk) return "Only images (JPG, PNG, WEBP, GIF, HEIC) and PDF files are allowed.";
    if (head && !sniffDocument(head)) return "The file's contents are not a valid image or PDF.";
    return null;
  }
  if (!["xlsx", "csv", "txt"].includes(ext)) return "Upload an Excel (.xlsx) or CSV file.";
  if (head) {
    if (ext === "xlsx" && !startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return "The file is not a valid .xlsx workbook.";
    if (ext !== "xlsx" && head.includes(0)) return "The file is not a text CSV file.";
  }
  return null;
}
