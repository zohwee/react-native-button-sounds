// Resolves URLs for self-hosted pre-sliced clip files (`.m4a`).
// Consumers using `setPath(baseUrl)` host sliced clips at `<baseUrl>/<name>/<sampleId>.m4a`.

export const CLIP_FORMAT = 'm4a';

export function resolveClipUrl(
  name: string,
  sampleId: string,
  baseUrl: string,
  format: string = CLIP_FORMAT,
): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}${name}/${sampleId}.${format}`;
}
