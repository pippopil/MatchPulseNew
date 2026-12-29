import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { MatchAnalysis, FilterState, TelegramConfig, SignalRecord } from './types/football';
import { 
  getInitialMatchData, 
  exportMatchesToCSV,
  fetchMatchesFromParser,
  enrichMatchDetails
} from './services/footballParser';
import { 
  getStoredTelegramConfig, 
  saveStoredTelegramConfig, 
  evaluateMatchForTelegramAlert, 
  sendLiveGoalTelegramNotification,
  sendH2HDominanceTelegramAlert,
  getH2HAlertKey
} from './services/telegramService';
import { Header } from './components/Header';
import { FilterBar } from './components/FilterBar';
import { MatchList } from './components/MatchList';

const MatchDetail = lazy(() =>
  import('./components/MatchDetail').then((m) => ({ default: m.MatchDetail }))
);
const TelegramSettingsModal = lazy(() =>
  import('./components/TelegramSettingsModal').then((m) => ({ default: m.TelegramSettingsModal }))
);
import { LiveGoalRadarBanner } from './components/LiveGoalRadarBanner';
import { SignalTrackerPanel } from './components/SignalTrackerPanel';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AdSlot } from './components/AdSlot';
import { evaluateLiveGoalSignal } from './services/liveGoalSignalService';
import {
  getTrackedSignals,
  syncSignalsWithMatches,
  clearTrackedSignals
} from './services/signalTrackerService';
import {
  hideNativeSplashScreen,
  isNativeCapacitor,
  loadCachedMatches,
  syncNativeStatusBar
} from './utils/platform';
import { PWAInstallButton } from './components/PWAInstallButton';

const UpdateModal = lazy(() =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal }))
);
import {
  LocalAppInfo,
  UpdateCheckResult,
  getLocalAppInfo,
  checkForAppUpdate
} from './services/updateService';
import {
  Bell,
  BarChart2,
  Flame,
  ListFilter,
  Settings2,
  ChevronLeft,
  Play,
  Pause,
  RotateCw,
  RefreshCw,
  Send,
  Download,
  Moon,
  Sun,
  MonitorDown
} from 'lucide-react';

type MobileTab = 'matches' | 'radar' | 'analysis' | 'settings';

export default function App() {
  const [matches, setMatches] = useState<MatchAnalysis[]>(() => {
    const cached = loadCachedMatches('flashscore');
    return cached?.matches && cached.matches.length > 0 ? cached.matches : getInitialMatchData();
  });
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(() => matches[0]?.id || null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('matches');
  const [isMonitoring, setIsMonitoring] = useState<boolean>(true);
  const [isAppActive, setIsAppActive] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [enrichingMatchId, setEnrichingMatchId] = useState<string | null>(null);
  const enrichedCacheRef = useRef<Map<string, { data: MatchAnalysis; fetchedAt: number }>>(new Map());
  const [refreshInterval, setRefreshInterval] = useState<number>(15);
  const [countdown, setCountdown] = useState<number>(15);
  const [isDark, setIsDark] = useState<boolean>(true);
  const [telegramConfig, setTelegramConfig] = useState<TelegramConfig>(() => getStoredTelegramConfig());
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState<boolean>(false);
  const [appInfo, setAppInfo] = useState<LocalAppInfo>(() => ({
    version: '1.0.0',
    build: 0,
    platform: isNativeCapacitor() ? 'android' : 'web',
    repo: 'pippopil/MatchPulseNew',
    canSelfUpdate: false
  }));
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [recentNotification, setRecentNotification] = useState<{
    id: string;
    title: string;
    message: string;
  } | null>(null);
  const [lastH2HAlertKey, setLastH2HAlertKey] = useState<string | null>(null);
  const [signalRecords, setSignalRecords] = useState<SignalRecord[]>(() => getTrackedSignals());

  const [filters, setFilters] = useState<FilterState>({
    sourceType: 'flashscore',
    status: 'all',
    liveSignalFilter: 'all',
    timeRange: 'all',
    liveMinuteMin: 0,
    liveMinuteMax: 90,
    minOver25Percent: 0,
    minFirstHalfGoalPercent: 0,
    minLateGoalPercent: 0,
    minBttsPercent: 0,
    searchQuery: '',
    tournament: 'all'
  });

  // Dark mode + native Android status bar sync
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    syncNativeStatusBar(isDark);
  }, [isDark]);

  // Refs for hardware Back button handler
  const isUpdateModalOpenRef = useRef(isUpdateModalOpen);
  isUpdateModalOpenRef.current = isUpdateModalOpen;
  const isTelegramModalOpenRef = useRef(isTelegramModalOpen);
  isTelegramModalOpenRef.current = isTelegramModalOpen;
  const mobileTabRef = useRef(mobileTab);
  mobileTabRef.current = mobileTab;

  // Native Android lifecycle: hide splash, pause polling in background, handle hardware Back button
  useEffect(() => {
    hideNativeSplashScreen();

    const handleVisibility = () => {
      setIsAppActive(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let cleanupListeners: Array<() => void> = [];
    let cancelled = false;

    if (isNativeCapacitor()) {
      import('@capacitor/app')
        .then(async ({ App: CapApp }) => {
          if (cancelled) return;

          const stateHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
            setIsAppActive(isActive);
          });
          cleanupListeners.push(() => {
            stateHandle.remove().catch(() => {});
          });

          const backHandle = await CapApp.addListener('backButton', () => {
            if (isUpdateModalOpenRef.current) {
              setIsUpdateModalOpen(false);
              return;
            }
            if (isTelegramModalOpenRef.current) {
              setIsTelegramModalOpen(false);
              return;
            }
            if (mobileTabRef.current !== 'matches') {
              setMobileTab('matches');
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            if (window.scrollY > 120) {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            CapApp.exitApp().catch(() => {});
          });
          cleanupListeners.push(() => {
            backHandle.remove().catch(() => {});
          });
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      cleanupListeners.forEach((fn) => fn());
    };
  }, []);

  // Manual & silent startup update check
  const handleCheckForUpdates = async (silent = false) => {
    if (!silent) {
      setIsCheckingUpdate(true);
      setUpdateError(null);
    }
    try {
      const info = await getLocalAppInfo();
      setAppInfo(info);
      const result = await checkForAppUpdate(info);
      setUpdateResult(result);
    } catch (err) {
      if (!silent) {
        setUpdateError(err instanceof Error ? err.message : 'Не удалось проверить обновления');
      }
    } finally {
      if (!silent) {
        setIsCheckingUpdate(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    getLocalAppInfo()
      .then((info) => {
        if (!active) return null;
        setAppInfo(info);
        return checkForAppUpdate(info);
      })
      .then((res) => {
        if (active && res) setUpdateResult(res);
      })
      .catch(() => {
        // Silent check on startup should not bother user
      });
    return () => {
      active = false;
    };
  }, []);

  const mergeWithEnrichedCache = (incoming: MatchAnalysis[]): MatchAnalysis[] => {
    return incoming.map((m) => {
      const cached = enrichedCacheRef.current.get(m.id)?.data;
      if (!cached) return m;
      const candidateHt = m.halfTimeScore || cached.halfTimeScore;
      let safeHalfTimeScore = candidateHt;
      if (candidateHt && m.homeScore !== undefined && m.awayScore !== undefined) {
        const htMatch = candidateHt.match(/^(\d+)\s*:\s*(\d+)$/);
        if (htMatch && (Number(htMatch[1]) > m.homeScore || Number(htMatch[2]) > m.awayScore)) {
          safeHalfTimeScore = m.halfTimeScore || undefined;
        }
      }
      return {
        ...m,
        homeTeamStats: m.homeTeamStats?.isReal ? m.homeTeamStats : cached.homeTeamStats?.isReal ? cached.homeTeamStats : m.homeTeamStats,
        awayTeamStats: m.awayTeamStats?.isReal ? m.awayTeamStats : cached.awayTeamStats?.isReal ? cached.awayTeamStats : m.awayTeamStats,
        h2h: m.h2h?.isReal ? m.h2h : cached.h2h?.isReal ? cached.h2h : m.h2h,
        isRealForm: Boolean(m.isRealForm || cached.isRealForm),
        isRealH2H: Boolean(m.isRealH2H || cached.isRealH2H),
        isRealEvents: Boolean(m.isRealEvents || cached.isRealEvents),
        statsSource: m.statsSource || cached.statsSource,
        halfTimeScore: safeHalfTimeScore,
        liveEvents: m.liveEvents && m.liveEvents.length > 0 ? m.liveEvents : cached.liveEvents,
        liveStats: m.liveStats?.isReal ? m.liveStats : cached.liveStats?.isReal ? cached.liveStats : m.liveStats,
        externalIds: { ...(cached.externalIds || {}), ...(m.externalIds || {}) },
        metrics: cached.isRealForm && !m.isRealForm ? cached.metrics : m.metrics,
        intervals15: cached.isRealForm && !m.isRealForm ? cached.intervals15 : m.intervals15
      };
    });
  };

  // Запуск парсера при монтировании и при переключении источника
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    fetchMatchesFromParser(filters.sourceType)
      .then((parsed) => {
        if (isMounted && parsed && parsed.length > 0) {
          const merged = mergeWithEnrichedCache(parsed);
          setMatches(merged);
          setSelectedMatchId((prev) => {
            const exists = merged.some((m) => m.id === prev);
            return exists ? prev : merged[0].id;
          });
        }
      })
      .catch((err) => console.error('Parser fetch error:', err))
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [filters.sourceType]);

  // Selected match instance (with live loading flag while real stats are being fetched)
  const selectedMatch = useMemo(() => {
    const found = matches.find((m) => m.id === selectedMatchId) || matches[0] || null;
    if (!found) return null;
    return {
      ...found,
      statsLoading: enrichingMatchId === found.id
    };
  }, [matches, selectedMatchId, enrichingMatchId]);

  // On-demand enrichment of real form, last 10 matches, H2H, live stats, and events for the selected match
  useEffect(() => {
    const target = matches.find((m) => m.id === selectedMatchId) || matches[0];
    if (!target) return;

    const cached = enrichedCacheRef.current.get(target.id);
    const now = Date.now();
    const needsRefresh =
      !cached ||
      (target.status === 'live' && now - cached.fetchedAt > 25_000) ||
      (!target.isRealForm && now - cached.fetchedAt > 5 * 60 * 1000);

    if (!needsRefresh) return;

    let cancelled = false;
    setEnrichingMatchId(target.id);

    enrichMatchDetails(target)
      .then((enriched) => {
        if (cancelled) return;
        enrichedCacheRef.current.set(target.id, { data: enriched, fetchedAt: Date.now() });
        setMatches((prev) =>
          prev.map((m) => (m.id === enriched.id ? { ...m, ...enriched, statsLoading: false } : m))
        );
      })
      .catch(() => {
        // Keep current honest state
      })
      .finally(() => {
        if (!cancelled) {
          setEnrichingMatchId((cur) => (cur === target.id ? null : cur));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMatchId, matches.length]);

  // Filtering matches
  const filteredMatches = useMemo(() => {
    return matches.filter((match) => {
      // 0. Source filter
      if (match.sourceType && match.sourceType !== filters.sourceType) {
        return false;
      }

      // 1. Status filter
      if (filters.status !== 'all' && match.status !== filters.status) {
        return false;
      }

      // 1B. Live goal signal filter (all strategies)
      if (filters.liveSignalFilter !== 'all') {
        if (match.status !== 'live') return false;
        const sig = evaluateLiveGoalSignal(match);
        if (filters.liveSignalFilter === 'brewing' && !sig.isGoalBrewing) return false;
        if (filters.liveSignalFilter === 'first_half_0_0' && !sig.isFirstHalf00GoalLikely) return false;
        if (filters.liveSignalFilter === 'second_half_over05' && !sig.isSecondHalfOver05) return false;
        if (filters.liveSignalFilter === 'team_itb' && !sig.isTeamItb) return false;
        if (filters.liveSignalFilter === 'dry_under' && !sig.isDryUnder) return false;
        if (filters.liveSignalFilter === 'any_signal' && !sig.hasAnySignal) return false;
      }

      // 2. Search query (team or tournament)
      if (filters.searchQuery.trim()) {
        const query = filters.searchQuery.toLowerCase();
        const homeMatch = match.homeTeam.toLowerCase().includes(query);
        const awayMatch = match.awayTeam.toLowerCase().includes(query);
        const tourMatch = match.tournament.toLowerCase().includes(query);
        if (!homeMatch && !awayMatch && !tourMatch) return false;
      }

      // 3. Time range filter for upcoming matches
      if (filters.timeRange !== 'all' && match.status === 'upcoming') {
        const startTime = new Date(match.startTime).getTime();
        const now = Date.now();
        const diffHours = (startTime - now) / (1000 * 60 * 60);

        if (filters.timeRange === '1h' && diffHours > 1) return false;
        if (filters.timeRange === '3h' && diffHours > 3) return false;
        if (filters.timeRange === '6h' && diffHours > 6) return false;
      }

      // 4. Live minute range
      if (match.status === 'live' && match.liveMinute !== undefined) {
        if (match.liveMinute < filters.liveMinuteMin || match.liveMinute > filters.liveMinuteMax) {
          return false;
        }
      }

      // 5. Goal percentage filters
      if (filters.minOver25Percent > 0 && match.metrics.predTotalOver25 < filters.minOver25Percent) {
        return false;
      }
      if (filters.minFirstHalfGoalPercent > 0 && match.metrics.firstHalfGoalProb < filters.minFirstHalfGoalPercent) {
        return false;
      }
      if (filters.minLateGoalPercent > 0 && (match.intervals15.lateGoalRiskPercent < filters.minLateGoalPercent)) {
        return false;
      }
      if (filters.minBttsPercent > 0 && match.metrics.predBTTS < filters.minBttsPercent) {
        return false;
      }

      return true;
    });
  }, [matches, filters]);

  // Automatically record & resolve live signals for hit-rate backtesting
  useEffect(() => {
    if (matches.length === 0) return;
    const synced = syncSignalsWithMatches(matches);
    setSignalRecords(synced);
  }, [matches]);

  // Automated Telegram alert dispatcher when matches update or reach critical late phase
  useEffect(() => {
    if (!telegramConfig.enabled || !telegramConfig.botToken || !telegramConfig.chatId) return;

    for (const match of matches) {
      evaluateMatchForTelegramAlert(match, telegramConfig).catch((err) => {
        console.error('Failed to dispatch Telegram alert:', err);
      });
    }
  }, [matches, telegramConfig]);

  // Automated Telegram push notification when selected match has an abnormal H2H win rate
  useEffect(() => {
    if (!selectedMatch) return;
    if (!telegramConfig.enabled || !telegramConfig.notifyOnH2HDominance) return;
    if (!telegramConfig.botToken.trim() || !telegramConfig.chatId.trim()) return;

    let cancelled = false;
    sendH2HDominanceTelegramAlert(selectedMatch, telegramConfig)
      .then((res) => {
        if (!cancelled && res.sent && res.success) {
          setLastH2HAlertKey(getH2HAlertKey(selectedMatch, res.analysis));
          setRecentNotification({
            id: String(Date.now()),
            title: `Telegram Push · Аномалия H2H (${res.analysis.winRatePercent}%)`,
            message: `${res.analysis.dominantTeam}: ${res.analysis.dominantWins} из ${res.analysis.totalMatches} побед в очных встречах против ${res.analysis.opponentTeam}. Сигнал отправлен в Telegram.`
          });
          setTimeout(() => {
            setRecentNotification((prev) => (prev ? null : prev));
          }, 6000);
        }
      })
      .catch((err) => {
        console.error('Failed to dispatch selected-match H2H Telegram push:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMatch, telegramConfig]);

  // Real-time loop (countdown & sync with parser; automatically pauses when app is in background)
  useEffect(() => {
    if (!isMonitoring || !isAppActive) return;

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          // Периодический запрос актуальных данных по активному источнику
          fetchMatchesFromParser(filters.sourceType)
            .then((refreshed) => {
              if (refreshed && refreshed.length > 0) {
                const merged = mergeWithEnrichedCache(refreshed);
                setMatches(merged);
              }
            })
            .catch(() => {
              // Не симулируем фейковые голы при временной недоступности сети
            });
          return refreshInterval;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isMonitoring, isAppActive, refreshInterval, filters.sourceType]);

  // Manual refresh handler
  const handleManualRefresh = async () => {
    setIsLoading(true);
    try {
      const refreshed = await fetchMatchesFromParser(filters.sourceType);
      const merged = mergeWithEnrichedCache(refreshed);
      setMatches(merged);
      const active = merged.find((m) => m.id === selectedMatchId) || merged[0];
      if (active) {
        setEnrichingMatchId(active.id);
        enrichMatchDetails(active)
          .then((enriched) => {
            enrichedCacheRef.current.set(active.id, { data: enriched, fetchedAt: Date.now() });
            setMatches((prev) =>
              prev.map((m) => (m.id === enriched.id ? { ...m, ...enriched, statsLoading: false } : m))
            );
          })
          .finally(() => setEnrichingMatchId(null));
      }
      setCountdown(refreshInterval);
    } finally {
      setIsLoading(false);
    }
  };

  // Toggle monitoring
  const handleToggleMonitoring = () => {
    setIsMonitoring((prev) => !prev);
    if (!isMonitoring) {
      setCountdown(refreshInterval);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    const csvContent = exportMatchesToCSV(filteredMatches);
    const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `MatchPulse_Analytics_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const liveCount = matches.filter((m) => m.status === 'live').length;
  const liveRadarCount = useMemo(
    () =>
      matches.reduce(
        (acc, m) => (m.status === 'live' && evaluateLiveGoalSignal(m).hasAnySignal ? acc + 1 : acc),
        0
      ),
    [matches]
  );

  const sourceOptions: Array<{ id: FilterState['sourceType']; label: string }> = [
    { id: 'flashscore', label: '⚡ Источник 1' },
    { id: 'betboom', label: '🎯 BetBoom' },
    { id: 'fonbet', label: '🔴 Fonbet' },
    { id: 'sofascore', label: '📊 SofaScore' },
    { id: 'livescore', label: '🌍 Источник 3' },
    { id: 'espn', label: '🏆 Источник 4' }
  ];

  const sourceNames: Record<FilterState['sourceType'], string> = {
    flashscore: 'Источник 1',
    betboom: 'BetBoom',
    fonbet: 'Fonbet',
    sofascore: 'SofaScore',
    livescore: 'Источник 3',
    espn: 'Источник 4'
  };
  const sourceNameDisplay = sourceNames[filters.sourceType];

  const resetAllFilters = () => {
    setFilters({
      sourceType: 'flashscore',
      status: 'all',
      liveSignalFilter: 'all',
      timeRange: 'all',
      liveMinuteMin: 0,
      liveMinuteMax: 90,
      minOver25Percent: 0,
      minFirstHalfGoalPercent: 0,
      minLateGoalPercent: 0,
      minBttsPercent: 0,
      searchQuery: '',
      tournament: 'all'
    });
  };

  const isNative = isNativeCapacitor();

  return (
    <div className="min-h-screen bg-neutral-100 dark:bg-[#0B0F17] text-neutral-900 dark:text-neutral-100 transition-colors">
      {/* Top Navigation & Live Controls */}
      <Header
        isMonitoring={isMonitoring}
        onToggleMonitoring={handleToggleMonitoring}
        onManualRefresh={handleManualRefresh}
        isLoading={isLoading}
        refreshInterval={refreshInterval}
        onIntervalChange={(sec) => {
          setRefreshInterval(sec);
          setCountdown(sec);
        }}
        countdown={countdown}
        onExportCSV={handleExportCSV}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        liveMatchesCount={liveCount}
        totalMatchesCount={matches.length}
        currentSource={filters.sourceType}
        onSourceChange={(source) => setFilters((prev) => ({ ...prev, sourceType: source }))}
        onOpenTelegramSettings={() => setIsTelegramModalOpen(true)}
        isTelegramEnabled={telegramConfig.enabled}
        appVersion={appInfo.version}
        hasUpdate={Boolean(updateResult?.hasUpdate)}
        onOpenUpdate={() => setIsUpdateModalOpen(true)}
      />

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-8">
        {/* ================= DESKTOP LAYOUT (lg+) ================= */}
        <div className="hidden lg:block space-y-6">
          {/* Info Banner on Active Monitoring */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
            <div className="flex items-center gap-3">
              <div className={`w-3 h-3 rounded-full ${isMonitoring ? 'bg-emerald-500 animate-pulse' : 'bg-neutral-400'}`} />
              <div>
                <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                  <span>{isMonitoring ? 'Автоматический парсер запущен' : 'Мониторинг на паузе'}</span>
                  <span className="text-neutral-400">·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{sourceNameDisplay}</span>
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Авто-обновление каждые {refreshInterval}с · Очные встречи H2H и интервалы по 15 мин
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
              <div>
                Лайв матчей: <strong className="text-rose-600 dark:text-rose-400">{liveCount}</strong>
              </div>
              <div>·</div>
              <div>
                Предстоящих: <strong className="text-emerald-600 dark:text-emerald-400">{matches.length - liveCount}</strong>
              </div>
              <div>·</div>
              <div>
                След. опрос: <strong className="text-neutral-900 dark:text-white">{isMonitoring ? `${countdown}с` : 'Пауза'}</strong>
              </div>
            </div>
          </div>

          {/* Filters and Selection Bar */}
          <FilterBar
            filters={filters}
            onFilterChange={setFilters}
            totalMatches={matches.length}
            filteredCount={filteredMatches.length}
          />

          <AdSlot slotId="header_banner" />

          {/* Real-Time Live Goal Brewing & 1st-Half 0:0 Radar */}
          <LiveGoalRadarBanner
            matches={matches}
            selectedMatchId={selectedMatchId}
            activeSignalFilter={filters.liveSignalFilter}
            onSelectMatch={(m) => {
              setSelectedMatchId(m.id);
              window.scrollTo({ top: 180, behavior: 'smooth' });
            }}
            onSignalFilterChange={(signalFilter) =>
              setFilters((prev) => ({
                ...prev,
                status: signalFilter === 'all' ? 'all' : 'live',
                liveSignalFilter: signalFilter
              }))
            }
          />

          <AdSlot slotId="radar_inline" />

          {/* Automatic Signal Hit-Rate Backtest Panel */}
          <SignalTrackerPanel
            records={signalRecords}
            onClear={() => setSignalRecords(clearTrackedSignals())}
          />

          {/* Selected Match Detailed Analytics Card */}
          {selectedMatch && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight text-neutral-900 dark:text-white flex items-center gap-2">
                  <BarChart2 className="w-5 h-5 text-emerald-500" />
                  Детальный предматчевый и лайв анализ
                </h2>
                <span className="text-xs text-neutral-500 font-mono">
                  Выбран матч: {selectedMatch.homeTeam} — {selectedMatch.awayTeam}
                </span>
              </div>

              <Suspense
                fallback={
                  <div className="h-72 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 animate-pulse" />
                }
              >
                <MatchDetail
                  match={selectedMatch}
                  telegramConfig={telegramConfig}
                  lastH2HAlertKey={lastH2HAlertKey}
                  onOpenTelegramSettings={() => setIsTelegramModalOpen(true)}
                />
              </Suspense>
            </div>
          )}

          {/* Match List Table */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                Все матчи по фильтру ({filteredMatches.length})
              </h3>
              <span className="text-xs text-neutral-500">
                Показаны игры в реальном времени и ближайшие встречи
              </span>
            </div>

            <MatchList
              matches={filteredMatches}
              selectedMatchId={selectedMatchId}
              onSelectMatch={(m) => {
                setSelectedMatchId(m.id);
                window.scrollTo({ top: 180, behavior: 'smooth' });
              }}
              onResetFilters={resetAllFilters}
            />
          </div>

          <AdSlot slotId="match_list_feed" />
        </div>

        {/* ================= MOBILE TABBED LAYOUT (< lg) ================= */}
        <div className="lg:hidden space-y-3">
          {/* TAB 1: MATCHES */}
          {mobileTab === 'matches' && (
            <>
              {/* Compact Live Status Strip */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${isMonitoring ? 'bg-emerald-500 animate-pulse' : 'bg-neutral-400'}`} />
                  <button
                    type="button"
                    onClick={() => setMobileTab('settings')}
                    className="font-bold text-neutral-900 dark:text-white truncate"
                  >
                    {sourceNameDisplay}
                  </button>
                  <span className="text-neutral-400">·</span>
                  <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold shrink-0">
                    Live {liveCount}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0">
                  {isMonitoring ? `обн. ${countdown}с` : 'Пауза'}
                </div>
              </div>

              <FilterBar
                filters={filters}
                onFilterChange={setFilters}
                totalMatches={matches.length}
                filteredCount={filteredMatches.length}
              />

              <AdSlot slotId="header_banner" />

              <MatchList
                matches={filteredMatches}
                selectedMatchId={selectedMatchId}
                onSelectMatch={(m) => {
                  setSelectedMatchId(m.id);
                  setMobileTab('analysis');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onResetFilters={resetAllFilters}
              />

              <AdSlot slotId="match_list_feed" />
            </>
          )}

          {/* TAB 2: LIVE GOAL RADAR */}
          {mobileTab === 'radar' && (
            <>
              <div className="flex items-center justify-between px-1">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Flame className="w-4 h-4 text-rose-500" />
                    Радар голов Live
                  </h2>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Матчи с высоким давлением и 1-м таймом 0:0
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFilters((prev) => ({ ...prev, status: 'live', liveSignalFilter: 'all' }));
                    setMobileTab('matches');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 shrink-0"
                >
                  Все лайв ({liveCount})
                </button>
              </div>

              {liveRadarCount > 0 ? (
                <LiveGoalRadarBanner
                  matches={matches}
                  selectedMatchId={selectedMatchId}
                  activeSignalFilter={filters.liveSignalFilter}
                  onSelectMatch={(m) => {
                    setSelectedMatchId(m.id);
                    setMobileTab('analysis');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onSignalFilterChange={(signalFilter) => {
                    setFilters((prev) => ({
                      ...prev,
                      status: signalFilter === 'all' ? 'all' : 'live',
                      liveSignalFilter: signalFilter
                    }));
                    setMobileTab('matches');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              ) : (
                <div className="p-8 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
                  <Flame className="w-8 h-8 text-neutral-300 dark:text-neutral-700 mx-auto" />
                  <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    Активных сигналов сейчас нет
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Радар автоматически покажет матчи, когда в лайве начнётся высокое давление или затянется 0:0 в 1-м тайме.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMobileTab('matches')}
                    className="mt-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
                  >
                    Перейти к матчам
                  </button>
                </div>
              )}

              <AdSlot slotId="radar_inline" />

              <SignalTrackerPanel
                records={signalRecords}
                onClear={() => setSignalRecords(clearTrackedSignals())}
              />
            </>
          )}

          {/* TAB 3: MATCH ANALYSIS */}
          {mobileTab === 'analysis' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileTab('matches');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1 shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>К матчам</span>
                </button>
                {selectedMatch && (
                  <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate">
                    {selectedMatch.homeTeam} — {selectedMatch.awayTeam}
                  </span>
                )}
              </div>

              {selectedMatch ? (
                <Suspense
                  fallback={
                    <div className="h-72 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 animate-pulse" />
                  }
                >
                  <MatchDetail
                    match={selectedMatch}
                    telegramConfig={telegramConfig}
                    lastH2HAlertKey={lastH2HAlertKey}
                    onOpenTelegramSettings={() => setIsTelegramModalOpen(true)}
                  />
                </Suspense>
              ) : (
                <div className="p-8 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-center space-y-2">
                  <BarChart2 className="w-8 h-8 text-neutral-300 dark:text-neutral-700 mx-auto" />
                  <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                    Матч не выбран
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileTab('matches')}
                    className="mt-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
                  >
                    Выбрать матч
                  </button>
                </div>
              )}
            </>
          )}

          {/* TAB 4: SETTINGS */}
          {mobileTab === 'settings' && (
            <div className="space-y-3">
              {/* Monitoring Control Card */}
              <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${isMonitoring ? 'bg-emerald-500 animate-pulse' : 'bg-neutral-400'}`} />
                    <div>
                      <div className="text-sm font-bold text-neutral-900 dark:text-white">
                        {isMonitoring ? 'Парсер активен' : 'Парсер на паузе'}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
                        Live: {liveCount} · Всего: {matches.length} · {isMonitoring ? `опрос через ${countdown}с` : 'остановлен'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMonitoring}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      isMonitoring
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {isMonitoring ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                    <span>{isMonitoring ? 'Остановить' : 'Запустить'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleManualRefresh}
                    disabled={isLoading}
                    className="py-2.5 px-3 rounded-lg text-xs font-semibold border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-500' : ''}`} />
                    <span>Обновить</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    Интервал обновления
                  </span>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800">
                    {[15, 30, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setRefreshInterval(sec);
                          setCountdown(sec);
                        }}
                        className={`px-3 py-1 rounded-md text-xs font-mono font-bold transition-colors ${
                          refreshInterval === sec
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {sec}с
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Data Source Card */}
              <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-2.5">
                <div className="text-xs font-bold text-neutral-900 dark:text-white">
                  Источник данных
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {sourceOptions.map((src) => {
                    const active = filters.sourceType === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, sourceType: src.id }))}
                        className={`py-2.5 px-3 rounded-lg text-xs font-semibold border transition-colors text-left ${
                          active
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                            : 'bg-neutral-50 dark:bg-neutral-800/70 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200'
                        }`}
                      >
                        {src.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notifications & Tools Card */}
              <div className="rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-200 dark:divide-neutral-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsUpdateModalOpen(true)}
                  className="w-full p-4 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        updateResult?.hasUpdate
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                          : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200'
                      }`}
                    >
                      <RefreshCw className={`w-4 h-4 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">
                        Обновление приложения
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                        {updateResult?.hasUpdate
                          ? `Доступна v${updateResult.latestVersion} (сборка #${updateResult.latestBuild})`
                          : `Установлена v${appInfo.version}${appInfo.build > 0 ? ` (#${appInfo.build})` : ''}`}
                      </div>
                    </div>
                  </div>
                  {updateResult?.hasUpdate ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shrink-0">
                      Обновить
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Проверить
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsTelegramModalOpen(true)}
                  className="w-full p-4 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">
                        Telegram-бот
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {telegramConfig.enabled ? 'Уведомления включены' : 'Не подключен — нажать для настройки'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      telegramConfig.enabled ? 'bg-sky-500' : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setIsDark((prev) => !prev)}
                  className="w-full p-4 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">
                        Тема оформления
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {isDark ? 'Тёмная тема' : 'Светлая тема'}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Сменить
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="w-full p-4 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Download className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-white">
                        Экспорт в CSV
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Сохранить текущую выборку ({filteredMatches.length} матчей)
                      </div>
                    </div>
                  </div>
                </button>

                {!isNative && (
                  <a
                    href="/api/download-launcher"
                    download="MatchPulse.bat"
                    className="w-full p-4 flex items-center justify-between text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center shrink-0">
                        <MonitorDown className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900 dark:text-white">
                          Лаунчер для ПК
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Скачать автономный MatchPulse.bat
                        </div>
                      </div>
                    </div>
                  </a>
                )}

                <div className="p-3 empty:hidden">
                  <PWAInstallButton />
                </div>
              </div>

              <AdSlot slotId="settings_promo" />

              <p className="text-[11px] text-center text-neutral-500 px-2 pt-1">
                MatchPulse v{appInfo.version}{appInfo.build > 0 ? ` (#${appInfo.build})` : ''} · {isNative ? 'Android' : appInfo.platform === 'windows-exe' ? 'Windows EXE' : 'Web / Mobile'} · Анализ 15-мин интервалов и H2H
              </p>
            </div>
          )}
        </div>
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Мобильная навигация"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 safe-area-bottom"
      >
        <div className="grid grid-cols-4 h-16 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              setMobileTab('matches');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              mobileTab === 'matches'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <div className="relative">
              <ListFilter className="w-5 h-5" />
              {filteredMatches.length > 0 && (
                <span className="absolute -top-1.5 -right-3 px-1 min-w-[16px] h-4 rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-100 text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                  {filteredMatches.length > 99 ? '99+' : filteredMatches.length}
                </span>
              )}
            </div>
            <span>Матчи</span>
            {mobileTab === 'matches' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-emerald-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('radar');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              mobileTab === 'radar'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <div className="relative">
              <Flame className="w-5 h-5" />
              {liveRadarCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 px-1 min-w-[16px] h-4 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                  {liveRadarCount}
                </span>
              )}
            </div>
            <span>Радар</span>
            {mobileTab === 'radar' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('analysis');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              mobileTab === 'analysis'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <BarChart2 className="w-5 h-5" />
            <span>Анализ</span>
            {mobileTab === 'analysis' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-emerald-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('settings');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
              mobileTab === 'settings'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <div className="relative">
              <Settings2 className="w-5 h-5" />
              {updateResult?.hasUpdate ? (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              ) : telegramConfig.enabled ? (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-sky-500" />
              ) : null}
            </div>
            <span>Настройки</span>
            {mobileTab === 'settings' && (
              <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-emerald-500" />
            )}
          </button>
        </div>
      </nav>

      {/* Floating Goal Event Toast Notification */}
      {recentNotification && (
        <div className="fixed bottom-20 lg:bottom-6 right-3 lg:right-6 left-3 sm:left-auto z-50 sm:max-w-md bg-neutral-900 text-white p-4 rounded-xl shadow-2xl border border-emerald-500/50 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-emerald-400">
              {recentNotification.title}
            </div>
            <div className="mt-1 text-xs text-neutral-200">
              {recentNotification.message}
            </div>
          </div>
          <button
            onClick={() => setRecentNotification(null)}
            className="text-neutral-400 hover:text-white text-xs p-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Telegram Configuration Modal */}
      {isTelegramModalOpen && (
        <Suspense fallback={null}>
          <TelegramSettingsModal
            isOpen={isTelegramModalOpen}
            onClose={() => setIsTelegramModalOpen(false)}
            config={telegramConfig}
            onSave={(newCfg) => {
              setTelegramConfig(newCfg);
              saveStoredTelegramConfig(newCfg);
            }}
          />
        </Suspense>
      )}

      {/* In-App Update Modal */}
      {isUpdateModalOpen && (
        <Suspense fallback={null}>
          <UpdateModal
            isOpen={isUpdateModalOpen}
            onClose={() => setIsUpdateModalOpen(false)}
            appInfo={appInfo}
            updateResult={updateResult}
            isChecking={isCheckingUpdate}
            checkError={updateError}
            onCheckNow={() => handleCheckForUpdates(false)}
          />
        </Suspense>
      )}

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />

      <AdSlot
        slotId="settings_promo"
        className="hidden lg:block max-w-[1440px] mx-auto px-4 md:px-6 mt-6"
      />

      {/* Footer (desktop only; mobile uses bottom navigation) */}
      <footer className="hidden lg:block mt-16 border-t border-neutral-200 dark:border-neutral-800 py-6 safe-area-bottom text-center text-xs text-neutral-500 px-4">
        <p>MatchPulse Analytics · Парсер данных BetBoom, Fonbet, SofaScore и Flashscore · Расчет 15-минутных интервалов голов и H2H очных встреч</p>
      </footer>
    </div>
  );
}
