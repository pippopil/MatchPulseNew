import React, { useState } from 'react';
import {
  LocalAppInfo,
  UpdateCheckResult,
  downloadAndInstallAndroidUpdate,
  openAndroidInstallPermission,
  triggerWindowsSelfUpdate,
  formatBytes,
} from '../services/updateService';
import {
  X,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Smartphone,
  Monitor,
  Globe,
  ShieldCheck,
} from 'lucide-react';

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  appInfo: LocalAppInfo;
  updateResult: UpdateCheckResult | null;
  isChecking: boolean;
  checkError: string | null;
  onCheckNow: () => Promise<void>;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  appInfo,
  updateResult,
  isChecking,
  checkError,
  onCheckNow,
}) => {
  const [phase, setPhase] = useState<'idle' | 'downloading' | 'installing' | 'permission' | 'restarting' | 'error'>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!isOpen) return null;

  const hasUpdate = Boolean(updateResult?.hasUpdate);

  const handleAndroidUpdate = async () => {
    const asset = updateResult?.androidApkAsset;
    if (!asset) return;
    setActionError(null);
    setProgress(0);
    setPhase('downloading');
    try {
      const res = await downloadAndInstallAndroidUpdate(asset.downloadUrl, (ev) => {
        setProgress(ev.percent);
      });
      if (res.needsPermission) {
        setPhase('permission');
        return;
      }
      if (res.signatureMismatch) {
        const fpNote =
          res.installedFingerprint && res.downloadedFingerprint
            ? ` (установлен: ${res.installedFingerprint}, новый: ${res.downloadedFingerprint})`
            : '';
        setActionError(
          `Подпись новой сборки не совпадает с установленным приложением${fpNote}. Android запрещает обновлять поверх при разных ключах. Один раз переустановите свежий APK — начиная со следующей версии ключ зафиксирован в CI и обновления будут ставиться поверх без удаления.`
        );
        setPhase('error');
        return;
      }
      if (res.versionDowngrade) {
        setActionError(
          `Номер сборки нового APK (#${res.downloadedBuild ?? '?'}) меньше установленного (#${res.installedBuild ?? '?'}). Android запрещает откат версии поверх.`
        );
        setPhase('error');
        return;
      }
      setPhase('installing');
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка загрузки обновления APK.');
      setPhase('error');
    }
  };

  const handleWindowsSelfUpdate = async () => {
    const asset = updateResult?.windowsExeAsset;
    if (!asset) return;
    setActionError(null);
    setPhase('downloading');
    try {
      await triggerWindowsSelfUpdate(asset.downloadUrl);
      setPhase('restarting');
      // Reload browser UI once the new MatchPulse.exe spins up
      setTimeout(() => {
        window.location.reload();
      }, 4500);
    } catch (err: any) {
      setActionError(err?.message || 'Не удалось обновить MatchPulse.exe.');
      setPhase('error');
    }
  };

  const handleReloadWeb = async () => {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
      for (const reg of regs) {
        await reg.update().catch(() => {});
      }
    }
    window.location.reload();
  };

  const platformIcon =
    appInfo.platform === 'android' ? (
      <Smartphone className="w-4 h-4 text-emerald-500" />
    ) : appInfo.platform === 'windows-exe' ? (
      <Monitor className="w-4 h-4 text-blue-500" />
    ) : (
      <Globe className="w-4 h-4 text-sky-500" />
    );

  const platformLabel =
    appInfo.platform === 'android'
      ? 'Android APK'
      : appInfo.platform === 'windows-exe'
      ? 'Windows MatchPulse.exe'
      : 'Web / PWA';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900">
          <div className="flex items-center gap-2.5">
            {platformIcon}
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                Обновление MatchPulse
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {platformLabel} · без переустановки
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-colors"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          {/* Version Comparison Strip */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/60">
              <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                Установлена
              </div>
              <div className="mt-1 font-mono tabular-nums text-base font-bold text-neutral-900 dark:text-white">
                v{appInfo.version}
              </div>
              <div className="text-[10px] font-mono text-neutral-400">
                {appInfo.build > 0 ? `сборка #${appInfo.build}` : 'локальная сборка'}
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border ${
                hasUpdate
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/70'
                  : 'bg-neutral-50 dark:bg-neutral-800/60 border-neutral-200 dark:border-neutral-700/60'
              }`}
            >
              <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                Последний релиз
              </div>
              <div
                className={`mt-1 font-mono tabular-nums text-base font-bold ${
                  hasUpdate ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-900 dark:text-white'
                }`}
              >
                {updateResult ? `v${updateResult.latestVersion}` : '—'}
              </div>
              <div className="text-[10px] font-mono text-neutral-400">
                {updateResult
                  ? updateResult.latestBuild > 0
                    ? `сборка #${updateResult.latestBuild}`
                    : updateResult.latestTag
                  : 'не проверено'}
              </div>
            </div>
          </div>

          {/* Status Message */}
          {checkError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{checkError}</span>
            </div>
          )}

          {!checkError && updateResult && !hasUpdate && (
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>У вас установлена последняя версия приложения.</span>
            </div>
          )}

          {/* Release Notes */}
          {updateResult?.releaseNotes && hasUpdate && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                Что нового в {updateResult.releaseName}:
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800 max-h-32 overflow-y-auto whitespace-pre-line text-[11px] text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {updateResult.releaseNotes.slice(0, 700)}
              </div>
            </div>
          )}

          {/* Android Debug Signature Notice */}
          {appInfo.platform === 'android' && hasUpdate && updateResult?.androidIsDebugOnly && (
            <div className="p-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Обновление устанавливается поверх текущей версии с сохранением данных. Чтобы ключ подписи не сбрасывался даже после пауз более 7 дней, добавьте свой keystore в GitHub Secrets (<code className="font-mono text-[10px]">ANDROID_KEYSTORE_BASE64</code>).
              </span>
            </div>
          )}

          {/* Progress Bar */}
          {phase === 'downloading' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                <span>
                  {appInfo.platform === 'windows-exe'
                    ? 'Загрузка нового MatchPulse.exe...'
                    : 'Загрузка обновления APK...'}
                </span>
                {appInfo.platform === 'android' && <strong>{progress}%</strong>}
              </div>
              <div className="h-2 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                <div
                  className={`h-full bg-emerald-500 transition-all duration-200 ${
                    appInfo.platform === 'windows-exe' ? 'w-3/4 animate-pulse' : ''
                  }`}
                  style={appInfo.platform === 'android' ? { width: `${Math.max(4, progress)}%` } : undefined}
                />
              </div>
            </div>
          )}

          {phase === 'permission' && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 space-y-2">
              <p>Разрешите установку обновлений из MatchPulse в настройках Android, затем нажмите «Обновить» снова.</p>
              <button
                type="button"
                onClick={() => openAndroidInstallPermission().catch(() => {})}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
              >
                Открыть разрешение
              </button>
            </div>
          )}

          {phase === 'installing' && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Установщик Android открыт. Подтвердите обновление — все настройки сохранятся.</span>
            </div>
          )}

          {phase === 'restarting' && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span>Файл заменён! MatchPulse.exe перезапускается, страница обновится автоматически...</span>
            </div>
          )}

          {phase === 'error' && actionError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Primary Actions */}
          <div className="space-y-2 pt-1">
            {appInfo.platform === 'android' && hasUpdate && updateResult?.androidApkAsset && (
              <button
                type="button"
                onClick={handleAndroidUpdate}
                disabled={phase === 'downloading' || phase === 'restarting'}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>
                  Обновить до v{updateResult.latestVersion}
                  {updateResult.androidApkAsset.sizeBytes > 0
                    ? ` (${formatBytes(updateResult.androidApkAsset.sizeBytes)})`
                    : ''}
                </span>
              </button>
            )}

            {appInfo.platform === 'windows-exe' && hasUpdate && updateResult?.windowsExeAsset && (
              <button
                type="button"
                onClick={handleWindowsSelfUpdate}
                disabled={phase === 'downloading' || phase === 'restarting'}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>
                  Обновить и перезапустить (v{updateResult.latestVersion})
                </span>
              </button>
            )}

            {appInfo.platform === 'web' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {updateResult?.windowsExeAsset && (
                  <a
                    href={updateResult.windowsExeAsset.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 text-center"
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    <span>MatchPulse.exe</span>
                  </a>
                )}
                {updateResult?.androidApkAsset && (
                  <a
                    href={updateResult.androidApkAsset.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3 rounded-xl bg-neutral-900 dark:bg-neutral-800 hover:bg-neutral-800 dark:hover:bg-neutral-700 text-white font-bold flex items-center justify-center gap-1.5 text-center"
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span>Android APK</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleReloadWeb}
                  className="sm:col-span-2 py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 font-semibold flex items-center justify-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Обновить веб-интерфейс (PWA)</span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={onCheckNow}
                disabled={isChecking || phase === 'downloading' || phase === 'restarting'}
                className="flex-1 py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 font-semibold flex items-center justify-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>{isChecking ? 'Проверка...' : 'Проверить снова'}</span>
              </button>

              {updateResult?.releaseUrl && (
                <a
                  href={updateResult.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 font-semibold inline-flex items-center gap-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
