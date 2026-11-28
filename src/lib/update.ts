// New versions are GitHub releases of this repo, published by .github/workflows/release.yml.
export const latestReleaseUrl = 'https://api.github.com/repos/Tapash565/scalelab-mobile/releases/latest';
export const apkUrl = 'https://github.com/Tapash565/scalelab-mobile/releases/latest/download/scalelab.apk';

/** True when version `a` ("1.2.3", an optional leading "v") is higher than `b`. */
export function isNewer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff > 0;
  }
  return false;
}

/** The latest release's version when it is newer than `current`, otherwise null. Any network or API error means no update. */
export async function findUpdate(current: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchFn(latestReleaseUrl, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) return null;
    const { tag_name } = (await response.json()) as { tag_name?: string };
    return tag_name && isNewer(tag_name, current) ? tag_name.replace(/^v/, '') : null;
  } catch {
    return null;
  }
}
