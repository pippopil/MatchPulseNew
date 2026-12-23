/**
 * Централизованная конфигурация рекламных мест MatchPulse.
 *
 * Все слоты СКРЫТЫ по умолчанию (`ADS_ENABLED = false`).
 * Чтобы включить рекламу позже (по отдельной команде):
 *   1. Поставьте `ADS_ENABLED = true`
 *   2. Для нужного слота укажите `enabled: true`, `targetUrl` (https://...), `title`, `description`, `ctaLabel`.
 *
 * Пока `ADS_ENABLED === false` или у слота `enabled === false` / пустой `targetUrl`,
 * компонент <AdSlot /> возвращает `null` и не занимает места на странице.
 */

export const ADS_ENABLED = false;

export type AdSlotId =
  | 'header_banner'
  | 'radar_inline'
  | 'match_detail_top'
  | 'match_detail_bottom'
  | 'match_list_feed'
  | 'settings_promo';

export type AdSlotVariant = 'banner' | 'card' | 'inline';

export interface AdSlotConfig {
  id: AdSlotId;
  /** Описание места для быстрого поиска при настройке */
  placementLabel: string;
  /** Включён ли конкретный слот */
  enabled: boolean;
  /** Ссылка перехода на рекламируемый ресурс (только https:// или http://) */
  targetUrl: string;
  /** Заголовок объявления */
  title: string;
  /** Краткое описание / оффер */
  description?: string;
  /** Текст кнопки перехода */
  ctaLabel?: string;
  /** Необязательная метка (например, «Партнёр», «Бонус») */
  badge?: string;
  /** Необязательное изображение / логотип (URL) */
  imageUrl?: string;
  /** Визуальный формат блока */
  variant: AdSlotVariant;
}

export const AD_SLOTS: Record<AdSlotId, AdSlotConfig> = {
  header_banner: {
    id: 'header_banner',
    placementLabel: 'Верхний баннер под фильтрами (ПК и вкладка Матчи)',
    enabled: false,
    targetUrl: '',
    title: '',
    description: '',
    ctaLabel: 'Перейти',
    badge: 'Партнёр',
    variant: 'banner',
  },
  radar_inline: {
    id: 'radar_inline',
    placementLabel: 'Под Live-радаром голов (ПК и вкладка Радар)',
    enabled: false,
    targetUrl: '',
    title: '',
    description: '',
    ctaLabel: 'Подробнее',
    badge: 'Реклама',
    variant: 'inline',
  },
  match_detail_top: {
    id: 'match_detail_top',
    placementLabel: 'Внутри карточки матча сразу под вкладками',
    enabled: false,
    targetUrl: '',
    title: '',
    description: '',
    ctaLabel: 'Открыть',
    badge: 'Партнёр',
    variant: 'inline',
  },
  match_detail_bottom: {
    id: 'match_detail_bottom',
    placementLabel: 'Внизу карточки выбранного матча',
    enabled: false,
    targetUrl: '',
    title: '',
    description: '',
    ctaLabel: 'Перейти',
    badge: 'Реклама',
    variant: 'card',
  },
  match_list_feed: {
    id: 'match_list_feed',
    placementLabel: 'В ленте / под списком матчей',
    enabled: false,
    targetUrl: '',
    title: '',
    description: '',
    ctaLabel: 'Перейти',
    badge: 'Партнёр',
    variant: 'banner',
  },
  settings_promo: {
    id: 'settings_promo',
    placementLabel: 'Во вкладке Настройки (мобильная версия) / над футером',
    enabled: false,
    targetUrl: '',
    title: '',
    description: '',
    ctaLabel: 'Открыть',
    badge: 'Реклама',
    variant: 'card',
  },
};
