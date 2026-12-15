/**
 * Only same-site paths are allowed as a post-login destination. Rejects
 * protocol-relative ("//evil.com") and backslash ("/\evil.com") forms that
 * browsers treat as another host, and any control characters.
 */
export function safeNext(next: unknown): string {
  const s = String(next ?? "");
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || /[\u0000-\u001f\u007f]/.test(s)) return "/";
  return s;
}
