import React from 'react';
import { ExternalLink } from 'lucide-react';
import { ADS_ENABLED, AD_SLOTS, AdSlotId, AdSlotConfig } from '../config/adsConfig';

interface AdSlotProps {
  slotId: AdSlotId;
  className?: string;
  override?: Partial<AdSlotConfig>;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Переиспользуемый рекламный слот с переходом на внешний ресурс.
 * Полностью скрыт (возвращает `null`), пока `ADS_ENABLED === false`
 * или конкретный слот выключен / не заполнен `targetUrl`.
 */
export const AdSlot: React.FC<AdSlotProps> = ({ slotId, className = '', override }) => {
  if (!ADS_ENABLED) {
    return null;
  }

  const base = AD_SLOTS[slotId];
  if (!base) {
    return null;
  }

  const slot: AdSlotConfig = override ? { ...base, ...override } : base;

  if (!slot.enabled || !slot.title.trim() || !isSafeHttpUrl(slot.targetUrl)) {
    return null;
  }

  const badgeText = slot.badge || 'Реклама';
  const ctaText = slot.ctaLabel || 'Перейти';

  if (slot.variant === 'inline') {
    return (
      <div
        data-ad-slot={slot.id}
        className={`rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/40 px-3 py-2.5 flex items-center justify-between gap-3 ${className}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {slot.imageUrl && isSafeHttpUrl(slot.imageUrl) && (
            <img
              src={slot.imageUrl}
              alt=""
              className="w-8 h-8 rounded-md object-cover shrink-0 border border-neutral-200 dark:border-neutral-700"
              loading="lazy"
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] uppercase tracking-wider font-bold text-neutral-400 dark:text-neutral-500">
                {badgeText}
              </span>
              <span className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                {slot.title}
              </span>
            </div>
            {slot.description && (
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                {slot.description}
              </p>
            )}
          </div>
        </div>

        <a
          href={slot.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
        >
          <span>{ctaText}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    );
  }

  return (
    <div
      data-ad-slot={slot.id}
      className={`rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${className}`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        {slot.imageUrl && isSafeHttpUrl(slot.imageUrl) && (
          <img
            src={slot.imageUrl}
            alt=""
            className="w-11 h-11 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-neutral-700"
            loading="lazy"
          />
        )}
        <div className="min-w-0 space-y-0.5">
          <div className="text-[9px] uppercase tracking-wider font-bold text-neutral-400 dark:text-neutral-500">
            {badgeText}
          </div>
          <div className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white">
            {slot.title}
          </div>
          {slot.description && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-snug">
              {slot.description}
            </p>
          )}
        </div>
      </div>

      <a
        href={slot.targetUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
      >
        <span>{ctaText}</span>
        <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
};
