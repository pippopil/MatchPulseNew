import { registerPlugin } from '@capacitor/core';
import { isNativeCapacitor } from '../utils/platform';

declare const __APP_VERSION__: string | undefined;
declare const __APP_BUILD__: number | undefined;
declare const __GITHUB_REPO__: string | undefined;

export interface LocalAppInfo {
  version: string;
  build: number;
  platform: 'android' | 'windows-exe' | 'web';
  repo: string;
  canSelfUpdate: boolean;
  canRequestInstalls?: boolean;
}

export interface ReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
}

export interface UpdateCheckResult {
  checkedAt: string;
  currentVersion: string;
  currentBuild: number;
  latestVersion: string;
  latestTag: string;
  latestBuild: number;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  publishedAt: string;
  hasUpdate: boolean;
  androidApkAsset: ReleaseAssetInfo | null;
  androidIsDebugOnly: boolean;
  windowsExeAsset: ReleaseAssetInfo | null;
  windowsBatAsset: ReleaseAssetInfo | null;
}

export interface DownloadProgressEvent {
  percent: number;
  receivedBytes: number;
  totalBytes: number;
}

interface MatchPulseUpdaterPluginInterface {
  getAppInfo(): Promise<{
    version: string;
    build: number;
    packageName: string;
    canRequestInstalls: boolean;
  }>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  downloadAndInstall(options: { url: string }): Promise<{
    started?: boolean;
    needsPermission?: boolean;
    signatureMismatch?: boolean;
    installedFingerprint?: string;
    downloadedFingerprint?: string;
    versionDowngrade?: boolean;
    installedBuild?: number;
    downloadedBuild?: number;
  }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: DownloadProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const MatchPulseUpdater = registerPlugin<MatchPulseUpdaterPluginInterface>('MatchPulseUpdater');

const DEFAULT_REPO = 'pippopil/MatchPulseNew';

function getBuildDefaults(): { version: string; build: number; repo: string } {
  const version =
    (typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__
      ? __APP_VERSION__
      : '1.0.0'
    ).replace(/^v/i, '');
  const build =
    typeof __APP_BUILD__ !== 'undefined' && Number.isFinite(__APP_BUILD__)
      ? Number(__APP_BUILD__)
      : 0;
  const repo =
    typeof __GITHUB_REPO__ !== 'undefined' && __GITHUB_REPO__
      ? __GITHUB_REPO__
      : DEFAULT_REPO;
  return { version, build, repo };
}

function parseSemver(ver: string): number[] {
  const cleaned = ver.replace(/^v/i, '').trim().split('-')[0];
  return cleaned.split('.').map((p) => {
    const n = parseInt(p.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? n : 0;
  });
}

function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function extractBuildFromTag(tag: string, name: string): number {
  // Check "1.0.15" -> 15 or "(сборка #15)" -> 15
  const nameMatch = name.match(/#(\d+)/);
  if (nameMatch) {
    return parseInt(nameMatch[1], 10);
  }
  const parts = parseSemver(tag);
  if (parts.length >= 3 && parts[0] === 1 && parts[1] === 0) {
    return parts[2];
  }
  return 0;
}

export async function getLocalAppInfo(): Promise<LocalAppInfo> {
  const defaults = getBuildDefaults();

  if (isNativeCapacitor()) {
    try {
      const nativeInfo = await MatchPulseUpdater.getAppInfo();
      return {
        version: (nativeInfo.version || defaults.version).replace(/^v/i, ''),
        build: Number(nativeInfo.build) || defaults.build,
        platform: 'android',
        repo: defaults.repo,
        canSelfUpdate: true,
        canRequestInstalls: Boolean(nativeInfo.canRequestInstalls),
      };
    } catch {
      return {
        version: defaults.version,
        build: defaults.build,
        platform: 'android',
        repo: defaults.repo,
        canSelfUpdate: false,
      };
    }
  }

  // On desktop / Windows EXE / local dev, query /api/app-info
  try {
    const res = await fetch('/api/app-info', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      return {
        version: String(data.version || defaults.version).replace(/^v/i, ''),
        build: Number(data.build) || defaults.build,
        platform: data.platform === 'windows-exe' ? 'windows-exe' : 'web',
        repo: String(data.repo || defaults.repo),
        canSelfUpdate: Boolean(data.canSelfUpdate),
      };
    }
  } catch {
    // Offline or static host
  }

  return {
    version: defaults.version,
    build: defaults.build,
    platform: 'web',
    repo: defaults.repo,
    canSelfUpdate: false,
  };
}

export async function checkForAppUpdate(localInfo?: LocalAppInfo): Promise<UpdateCheckResult> {
  const info = localInfo ?? (await getLocalAppInfo());
  const repo = info.repo || DEFAULT_REPO;

  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error('Релизы в репозитории ещё не опубликованы.');
    }
    throw new Error(`Не удалось проверить обновления (HTTP ${res.status}).`);
  }

  const release = await res.json();
  const latestTag = String(release.tag_name || '').trim();
  const releaseName = String(release.name || latestTag || 'Новая версия');
  const latestVersion = latestTag.replace(/^v/i, '') || info.version;
  let latestBuild = extractBuildFromTag(latestTag, releaseName);

  const assets: any[] = Array.isArray(release.assets) ? release.assets : [];

  const toAsset = (raw: any): ReleaseAssetInfo | null => {
    if (!raw || !raw.browser_download_url) return null;
    return {
      name: String(raw.name || 'file'),
      downloadUrl: String(raw.browser_download_url),
      sizeBytes: Number(raw.size) || 0,
    };
  };

  // Prefer signed release APK over debug APK for seamless signature-matched updates
  const releaseApk = assets.find(
    (a) => typeof a.name === 'string' && a.name.toLowerCase().includes('release') && a.name.toLowerCase().endsWith('.apk')
  );
  const debugApk = assets.find(
    (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
  );
  const windowsExe = assets.find(
    (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe')
  );
  const windowsBat = assets.find(
    (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.bat')
  );

  // If version.json is attached, optionally refine build number
  const versionJsonAsset = assets.find(
    (a) => typeof a.name === 'string' && a.name.toLowerCase() === 'version.json'
  );
  if (versionJsonAsset?.browser_download_url && latestBuild === 0) {
    try {
      const vjRes = await fetch(versionJsonAsset.browser_download_url, { cache: 'no-store' });
      if (vjRes.ok) {
        const vj = await vjRes.json();
        if (Number.isFinite(Number(vj.build))) {
          latestBuild = Number(vj.build);
        }
      }
    } catch {
      // Optional metadata
    }
  }

  const verCmp = compareVersions(latestVersion, info.version);
  const hasUpdate =
    verCmp > 0 || (verCmp === 0 && latestBuild > 0 && info.build > 0 && latestBuild > info.build);

  return {
    checkedAt: new Date().toISOString(),
    currentVersion: info.version,
    currentBuild: info.build,
    latestVersion,
    latestTag,
    latestBuild,
    releaseName,
    releaseNotes: String(release.body || '').trim(),
    releaseUrl: String(release.html_url || `https://github.com/${repo}/releases/latest`),
    publishedAt: String(release.published_at || ''),
    hasUpdate,
    androidApkAsset: toAsset(releaseApk || debugApk),
    androidIsDebugOnly: !releaseApk && Boolean(debugApk),
    windowsExeAsset: toAsset(windowsExe),
    windowsBatAsset: toAsset(windowsBat),
  };
}

export async function downloadAndInstallAndroidUpdate(
  url: string,
  onProgress: (event: DownloadProgressEvent) => void
): Promise<{
  started?: boolean;
  needsPermission?: boolean;
  signatureMismatch?: boolean;
  installedFingerprint?: string;
  downloadedFingerprint?: string;
  versionDowngrade?: boolean;
  installedBuild?: number;
  downloadedBuild?: number;
}> {
  const handle = await MatchPulseUpdater.addListener('downloadProgress', onProgress);
  try {
    return await MatchPulseUpdater.downloadAndInstall({ url });
  } finally {
    await handle.remove().catch(() => {});
  }
}

export async function openAndroidInstallPermission(): Promise<void> {
  await MatchPulseUpdater.openInstallPermissionSettings();
}

export async function triggerWindowsSelfUpdate(
  downloadUrl: string
): Promise<{ ok: boolean; restarting?: boolean; error?: string }> {
  const res = await fetch('/api/self-update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ downloadUrl }),
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Не удалось выполнить обновление MatchPulse.exe');
  }
  return data;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}
