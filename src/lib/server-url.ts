export function normalizeConvexServerUrl(value: string): string | null {
  const input = value.trim();
  if (!/^https?:\/\//i.test(input)) return null;
  try {
    const url = new URL(input);
    if (
      url.username || url.password || url.search || url.hash ||
      url.hostname.endsWith(".convex.site")
    ) return null;
    return url.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
