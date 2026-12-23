/**
 * Хранит ручной и автоматический чёрный/белый список лиг для фильтрации live-сигналов.
 * Исключает «низовые» и убыточные на дистанции лиги из строгого отбора и Telegram.
 */

const STORAGE_KEY = 'matchpulse_league_lists_v1';

export interface LeagueListsState {
  manualBlacklist: string[];
  manualWhitelist: string[];
  autoBlacklist: string[];
  autoWhitelist: string[];
}

const EMPTY_STATE: LeagueListsState = {
  manualBlacklist: [],
  manualWhitelist: [],
  autoBlacklist: [],
  autoWhitelist: []
};

export function normalizeLeagueName(tournament: string): string {
  return (tournament || '').trim().toLowerCase();
}

export function getLeagueLists(): LeagueListsState {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return { ...EMPTY_STATE };
    const parsed = JSON.parse(raw);
    return {
      manualBlacklist: Array.isArray(parsed.manualBlacklist) ? parsed.manualBlacklist : [],
      manualWhitelist: Array.isArray(parsed.manualWhitelist) ? parsed.manualWhitelist : [],
      autoBlacklist: Array.isArray(parsed.autoBlacklist) ? parsed.autoBlacklist : [],
      autoWhitelist: Array.isArray(parsed.autoWhitelist) ? parsed.autoWhitelist : []
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

function saveLeagueLists(state: LeagueListsState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore quota errors
  }
}

export function updateAutoLeagueLists(autoBlacklist: string[], autoWhitelist: string[]): void {
  const current = getLeagueLists();
  saveLeagueLists({
    ...current,
    autoBlacklist: Array.from(new Set(autoBlacklist)),
    autoWhitelist: Array.from(new Set(autoWhitelist))
  });
}

export function toggleManualBlacklist(tournament: string): LeagueListsState {
  const current = getLeagueLists();
  const norm = normalizeLeagueName(tournament);
  const exists = current.manualBlacklist.some((l) => normalizeLeagueName(l) === norm);
  const next: LeagueListsState = {
    ...current,
    manualBlacklist: exists
      ? current.manualBlacklist.filter((l) => normalizeLeagueName(l) !== norm)
      : [...current.manualBlacklist, tournament.trim()],
    // Снимаем из белого списка, если добавляем в чёрный
    manualWhitelist: exists
      ? current.manualWhitelist
      : current.manualWhitelist.filter((l) => normalizeLeagueName(l) !== norm)
  };
  saveLeagueLists(next);
  return next;
}

export function toggleManualWhitelist(tournament: string): LeagueListsState {
  const current = getLeagueLists();
  const norm = normalizeLeagueName(tournament);
  const exists = current.manualWhitelist.some((l) => normalizeLeagueName(l) === norm);
  const next: LeagueListsState = {
    ...current,
    manualWhitelist: exists
      ? current.manualWhitelist.filter((l) => normalizeLeagueName(l) !== norm)
      : [...current.manualWhitelist, tournament.trim()],
    manualBlacklist: exists
      ? current.manualBlacklist
      : current.manualBlacklist.filter((l) => normalizeLeagueName(l) !== norm)
  };
  saveLeagueLists(next);
  return next;
}

export function isLeagueBlacklisted(tournament: string): boolean {
  const norm = normalizeLeagueName(tournament);
  if (!norm) return false;
  const state = getLeagueLists();
  if (state.manualWhitelist.some((l) => normalizeLeagueName(l) === norm)) return false;
  return (
    state.manualBlacklist.some((l) => normalizeLeagueName(l) === norm) ||
    state.autoBlacklist.some((l) => normalizeLeagueName(l) === norm)
  );
}

export function isLeagueWhitelisted(tournament: string): boolean {
  const norm = normalizeLeagueName(tournament);
  if (!norm) return false;
  const state = getLeagueLists();
  if (state.manualBlacklist.some((l) => normalizeLeagueName(l) === norm)) return false;
  return (
    state.manualWhitelist.some((l) => normalizeLeagueName(l) === norm) ||
    state.autoWhitelist.some((l) => normalizeLeagueName(l) === norm)
  );
}
