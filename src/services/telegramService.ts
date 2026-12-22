import { TelegramConfig, MatchAnalysis, H2HDominanceAnalysis } from '../types/football';
import { fetchWithTimeout, isNativeCapacitor, nativeHttpPost } from '../utils/platform';
import { evaluateLiveGoalSignal } from './liveGoalSignalService';

const TELEGRAM_CONFIG_KEY = 'matchpulse_telegram_config';

export const DEFAULT_TELEGRAM_CONFIG: TelegramConfig = {
  botToken: '',
  chatId: '',
  enabled: false,
  minGoalProbability: 75,
  notifyOnGoals: true,
  notifyOnLatePressure: true,
  notifyOnOver25: true,
  notifyOnH2HDominance: true,
  minH2HWinRatePercent: 70,
  minH2HMatches: 3,
};

// Хранилище успешно отправленных алертов во избежание дубликатов
const sentAlerts = new Set<string>();
// Защита от повторных авто-попыток при некорректном токене/сети в рамках сессии
const autoAttemptedH2HAlerts = new Set<string>();

export function getStoredTelegramConfig(): TelegramConfig {
  try {
    const raw = localStorage.getItem(TELEGRAM_CONFIG_KEY);
    if (!raw) return DEFAULT_TELEGRAM_CONFIG;
    return { ...DEFAULT_TELEGRAM_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_TELEGRAM_CONFIG;
  }
}

export function saveStoredTelegramConfig(config: TelegramConfig): void {
  try {
    localStorage.setItem(TELEGRAM_CONFIG_KEY, JSON.stringify(config));
    // Сбрасываем кэш неудачных авто-попыток после обновления настроек
    autoAttemptedH2HAlerts.clear();
  } catch (e) {
    console.error('Failed to save Telegram config to localStorage:', e);
  }
}

/**
 * Анализ очных встреч (H2H) на аномально высокий процент побед одного из соперников
 */
export function analyzeH2HDominance(
  match: MatchAnalysis,
  minWinRate = DEFAULT_TELEGRAM_CONFIG.minH2HWinRatePercent,
  minMatches = DEFAULT_TELEGRAM_CONFIG.minH2HMatches
): H2HDominanceAnalysis {
  const h2h = match.h2h;
  const homeWins = h2h?.homeWins || 0;
  const awayWins = h2h?.awayWins || 0;
  const draws = h2h?.draws || 0;
  const computedTotal = homeWins + draws + awayWins;
  const totalMatches = Math.max(h2h?.totalMatches || 0, computedTotal);

  if (totalMatches === 0) {
    return {
      totalMatches: 0,
      dominantSide: 'home',
      dominantTeam: match.homeTeam,
      opponentTeam: match.awayTeam,
      dominantWins: 0,
      opponentWins: 0,
      draws: 0,
      homeWinRate: 0,
      awayWinRate: 0,
      winRatePercent: 0,
      dominantGoals: 0,
      opponentGoals: 0,
      goalDiff: 0,
      thresholdPercent: minWinRate,
      minMatchesRequired: minMatches,
      isAnomaly: false,
      severity: 'none',
      summary: 'Недостаточно данных по очным встречам (H2H).',
    };
  }

  const homeWinRate = Math.round((homeWins / totalMatches) * 100);
  const awayWinRate = Math.round((awayWins / totalMatches) * 100);
  const dominantSide: 'home' | 'away' = homeWins >= awayWins ? 'home' : 'away';
  const dominantTeam = dominantSide === 'home' ? match.homeTeam : match.awayTeam;
  const opponentTeam = dominantSide === 'home' ? match.awayTeam : match.homeTeam;
  const dominantWins = dominantSide === 'home' ? homeWins : awayWins;
  const opponentWins = dominantSide === 'home' ? awayWins : homeWins;
  const winRatePercent = dominantSide === 'home' ? homeWinRate : awayWinRate;
  const dominantGoals = dominantSide === 'home' ? (h2h?.homeGoalsScored || 0) : (h2h?.awayGoalsScored || 0);
  const opponentGoals = dominantSide === 'home' ? (h2h?.awayGoalsScored || 0) : (h2h?.homeGoalsScored || 0);
  const goalDiff = dominantGoals - opponentGoals;

  const isAnomaly =
    totalMatches >= minMatches &&
    winRatePercent >= minWinRate &&
    dominantWins > opponentWins;

  const severity: 'none' | 'high' | 'extreme' = !isAnomaly
    ? 'none'
    : winRatePercent >= 80 || (dominantWins >= 4 && opponentWins === 0)
    ? 'extreme'
    : 'high';

  const summary = isAnomaly
    ? `${dominantTeam} выиграл ${dominantWins} из ${totalMatches} очных встреч (${winRatePercent}%), баланс мячей ${dominantGoals}:${opponentGoals}.`
    : `Лидер H2H — ${dominantTeam} (${winRatePercent}%, ${dominantWins} из ${totalMatches}), ниже порога аномалии ${minWinRate}%.`;

  return {
    totalMatches,
    dominantSide,
    dominantTeam,
    opponentTeam,
    dominantWins,
    opponentWins,
    draws,
    homeWinRate,
    awayWinRate,
    winRatePercent,
    dominantGoals,
    opponentGoals,
    goalDiff,
    thresholdPercent: minWinRate,
    minMatchesRequired: minMatches,
    isAnomaly,
    severity,
    summary,
  };
}

export function getH2HAlertKey(match: MatchAnalysis, analysis: H2HDominanceAnalysis): string {
  return `${match.id}_h2h_dom_${analysis.dominantSide}_${analysis.winRatePercent}_${analysis.totalMatches}`;
}

export function hasH2HAlertBeenSent(match: MatchAnalysis, analysis: H2HDominanceAnalysis): boolean {
  return sentAlerts.has(getH2HAlertKey(match, analysis));
}

/**
 * Отправка сообщения в Telegram через серверный прокси или прямой API запрос
 */
export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string
): Promise<{ success: boolean; message?: string }> {
  const cleanToken = botToken.trim();
  const cleanChatId = chatId.trim();

  if (!cleanToken || !cleanChatId) {
    return { success: false, message: 'Укажите токен бота и Chat ID' };
  }

  const payload = {
    chat_id: cleanChatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true
  };
  const telegramUrl = `https://api.telegram.org/bot${cleanToken}/sendMessage`;

  // 1. На Android/iOS (Capacitor) отправляем напрямую через нативный HTTP (без CORS)
  if (isNativeCapacitor()) {
    const nativeRes = await nativeHttpPost(telegramUrl, payload, undefined, 8000);
    if (nativeRes) {
      try {
        const data = await nativeRes.json();
        if (data?.ok) return { success: true };
        return { success: false, message: data?.description || 'Ошибка Telegram API' };
      } catch {
        return { success: false, message: 'Некорректный ответ Telegram API' };
      }
    }
  }

  // 2. Попытка отправки через серверный прокси (/api/telegram/send) на ПК / веб-версии
  if (!isNativeCapacitor()) {
    try {
      const res = await fetchWithTimeout('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: cleanToken, chatId: cleanChatId, text }),
      }, 6000);
      if (res.ok) {
        const data = await res.json();
        if (data.ok) return { success: true };
      }
    } catch {
      // Переход к прямому запросу
    }
  }

  // 3. Прямой запрос к Telegram Bot API
  try {
    const res = await fetchWithTimeout(telegramUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 7000);

    const data = await res.json();
    if (data.ok) {
      return { success: true };
    } else {
      return { success: false, message: data.description || 'Ошибка Telegram API' };
    }
  } catch (err: any) {
    return { success: false, message: err?.message || 'Ошибка сети при отправке в Telegram' };
  }
}

/**
 * Отправка push-уведомления в Telegram при аномально высоком проценте побед в H2H
 */
export async function sendH2HDominanceTelegramAlert(
  match: MatchAnalysis,
  config: TelegramConfig,
  options?: { force?: boolean }
): Promise<{
  sent: boolean;
  alreadySent?: boolean;
  success?: boolean;
  message?: string;
  analysis: H2HDominanceAnalysis;
}> {
  const analysis = analyzeH2HDominance(
    match,
    config.minH2HWinRatePercent ?? DEFAULT_TELEGRAM_CONFIG.minH2HWinRatePercent,
    config.minH2HMatches ?? DEFAULT_TELEGRAM_CONFIG.minH2HMatches
  );

  const force = Boolean(options?.force);

  if (!force) {
    if (!config.enabled || !config.notifyOnH2HDominance) {
      return { sent: false, analysis };
    }
    if (!config.botToken.trim() || !config.chatId.trim()) {
      return { sent: false, analysis };
    }
    if (!analysis.isAnomaly) {
      return { sent: false, analysis };
    }
  } else {
    if (!config.botToken.trim() || !config.chatId.trim()) {
      return {
        sent: false,
        success: false,
        message: 'Укажите токен бота и Chat ID в настройках Telegram',
        analysis,
      };
    }
  }

  const alertKey = getH2HAlertKey(match, analysis);
  if (!force) {
    if (sentAlerts.has(alertKey)) {
      return { sent: false, alreadySent: true, analysis };
    }
    if (autoAttemptedH2HAlerts.has(alertKey)) {
      return { sent: false, analysis };
    }
    autoAttemptedH2HAlerts.add(alertKey);
  }

  const severityTitle =
    analysis.severity === 'extreme'
      ? 'КРИТИЧЕСКОЕ ДОМИНИРОВАНИЕ В H2H'
      : 'АНОМАЛИЯ ОЧНЫХ ВСТРЕЧ (H2H)';

  const statusLine =
    match.status === 'live'
      ? `LIVE (${match.liveMinute ?? 0}') · Счет ${match.homeScore ?? 0}:${match.awayScore ?? 0}`
      : match.status === 'finished'
      ? `Завершен · Счет ${match.homeScore ?? 0}:${match.awayScore ?? 0}`
      : match.displayTime;

  const lines = [
    `🏆 <b>${severityTitle}</b>`,
    `🏟 ${match.tournament}`,
    `⚔️ <b>${match.homeTeam}</b> vs <b>${match.awayTeam}</b>`,
    `🕒 Статус: ${statusLine}`,
    `━━━━━━━━━━━━━━━━━━`,
    `🔥 Доминирующий соперник: <b>${analysis.dominantTeam}</b>`,
    `📊 Процент побед в H2H: <b>${analysis.winRatePercent}%</b> (${analysis.dominantWins} из ${analysis.totalMatches} матчей)`,
    `⚖️ Баланс H2H (В-Н-П): <b>${analysis.dominantWins} — ${analysis.draws} — ${analysis.opponentWins}</b>`,
    `⚽ Голы в H2H: <b>${analysis.dominantGoals} : ${analysis.opponentGoals}</b> (ср. тотал ${match.h2h.avgTotalGoals.toFixed(2)})`,
  ];

  if (match.odds) {
    lines.push(
      `💹 Котировки: П1 <b>${match.odds.homeWin}</b> · X <b>${match.odds.draw}</b> · П2 <b>${match.odds.awayWin}</b>`
    );
  }

  lines.push(
    `━━━━━━━━━━━━━━━━━━`,
    `<i>MatchPulse H2H Push (порог ≥ ${analysis.thresholdPercent}%, выборка ≥ ${analysis.minMatchesRequired})</i>`
  );

  const res = await sendTelegramMessage(config.botToken, config.chatId, lines.join('\n'));
  if (res.success) {
    sentAlerts.add(alertKey);
  }

  return {
    sent: true,
    success: res.success,
    message: res.message,
    analysis,
  };
}

/**
 * Отправка тестового уведомления для проверки связки бота
 */
export async function sendTelegramTestAlert(
  botToken: string,
  chatId: string
): Promise<{ success: boolean; message?: string }> {
  const now = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const message = [
    `⚽ <b>MatchPulse: Проверка связи с ботом</b>`,
    `━━━━━━━━━━━━━━━━━━`,
    `✅ Бот успешно подключен к MatchPulse!`,
    `🕒 Время проверки: <b>${now}</b>`,
    `🔔 Теперь вы будете получать оперативные сигналы:`,
    ` • 🏆 Аномальное доминирование в очных встречах (H2H)`,
    ` • 🚨 Пиковые отрезки голов (интервал 76-90+')`,
    ` • ⚽ Голы в режиме реального времени`,
    ` • 📈 Высокая вероятность ТБ 2.5`,
    `━━━━━━━━━━━━━━━━━━`,
    `<i>MatchPulse — Аналитический футбольный парсер</i>`
  ].join('\n');

  return await sendTelegramMessage(botToken, chatId, message);
}

/**
 * Проверка условий матча и авто-диспатч сигналов в Telegram
 */
export async function evaluateMatchForTelegramAlert(
  match: MatchAnalysis,
  config: TelegramConfig
): Promise<void> {
  if (!config.enabled || !config.botToken || !config.chatId) return;

  const matchId = match.id;
  const isLive = match.status === 'live';
  const liveMinute = match.liveMinute || 0;

  // 1. Алерт по опасной концовке матча (76-90+') с учётом стоп-факторов и конфлюенции
  if (config.notifyOnLatePressure && isLive && liveMinute >= 76 && liveMinute <= 90) {
    const liveSig = evaluateLiveGoalSignal(match);
    // Отсекаем ложные тревоги при удалениях, разгроме, застое и слабом подтверждении
    if (!liveSig.blockedByStopFactor && liveSig.confluenceCount >= 3) {
      const alertKey = `${matchId}_late_danger`;
      if (!sentAlerts.has(alertKey)) {
        sentAlerts.add(alertKey);

        const text = [
          `🔥 <b>СИГНАЛ: Опасная концовка матча (76-90+')</b>`,
          `🏆 ${match.tournament}`,
          `⚔️ <b>${match.homeTeam}</b> ${match.homeScore ?? 0} : ${match.awayScore ?? 0} <b>${match.awayTeam}</b>`,
          `⏱ Минута: <b>${liveMinute}'</b>`,
          `✅ Подтверждений: <b>${liveSig.confluenceCount}/4</b> (${liveSig.hasRealStats ? 'LIVE-стат' : 'Оценка'})`,
          `📈 Шанс гола в 15′: <b>${liveSig.next15MinGoalProb}%</b> · Риск концовки: <b>${match.intervals15.lateGoalRiskPercent}%</b>`,
          liveSig.rollingWindow.hasHistory ? `📊 Динамика: ${liveSig.rollingWindow.summary}` : `🎯 Вероятность ТБ 2.5: <b>${match.metrics.predTotalOver25}%</b>`,
          `<i>MatchPulse Live Alerts (Строгий фильтр)</i>`
        ].join('\n');

        await sendTelegramMessage(config.botToken, config.chatId, text);
      }
    }
  }

  // 2. Алерт по превышению вероятности гола / ТБ 2.5
  if (config.notifyOnOver25 && match.metrics.predTotalOver25 >= config.minGoalProbability) {
    const alertKey = `${matchId}_over25_prob_${match.metrics.predTotalOver25}`;
    if (!sentAlerts.has(alertKey)) {
      sentAlerts.add(alertKey);

      const text = [
        `🎯 <b>ВЫСОКАЯ ВЕРОЯТНОСТЬ ГОЛА (${match.metrics.predTotalOver25}%)</b>`,
        `🏆 ${match.tournament}`,
        `⚔️ <b>${match.homeTeam}</b> vs <b>${match.awayTeam}</b>`,
        `📊 Статус: ${isLive ? `LIVE (${liveMinute}')` : match.displayTime}`,
        `🔥 Пиковый интервал: <b>${match.metrics.highestScoringInterval}</b>`,
        `⚽ Ср. тотал H2H: <b>${match.h2h.avgTotalGoals.toFixed(2)}</b>`,
        `<i>MatchPulse Analytics</i>`
      ].join('\n');

      await sendTelegramMessage(config.botToken, config.chatId, text);
    }
  }
}

/**
 * Отправка сообщения о забитом голе в лайве
 */
export async function sendLiveGoalTelegramNotification(
  match: MatchAnalysis,
  player: string,
  minute: number,
  config: TelegramConfig
): Promise<void> {
  if (!config.enabled || !config.botToken || !config.chatId || !config.notifyOnGoals) return;

  const alertKey = `${match.id}_goal_${match.homeScore}_${match.awayScore}_${minute}`;
  if (sentAlerts.has(alertKey)) return;
  sentAlerts.add(alertKey);

  const text = [
    `⚽ <b>ГОЛ В ЛАЙВЕ! (${minute}')</b>`,
    `🏆 ${match.tournament}`,
    `⚔️ <b>${match.homeTeam} ${match.homeScore} : ${match.awayScore} ${match.awayTeam}</b>`,
    `👤 Автор: <b>${player}</b>`,
    `⏱ Текущая минута: <b>${minute}'</b>`,
    `<i>MatchPulse Live Tracker</i>`
  ].join('\n');

  await sendTelegramMessage(config.botToken, config.chatId, text);
}
