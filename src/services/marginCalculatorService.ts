import { MatchAnalysis } from '../types/football';
import { calculateOutcomeProbabilities } from './outcomeAndLineupsService';

export type MarginMarketMode = '3way' | '2way';

export interface MarginOutcomeInput {
  id: string;
  label: string;
  odd: number;
  modelProbPercent?: number | null; // Optional MatchPulse model probability for EV calculation
}

export interface MarginOutcomeEvaluation {
  id: string;
  label: string;
  odd: number;
  impliedProbPercent: number; // 1 / odd * 100
  fairProbPercent: number; // Normalized without vig (sums to 100%)
  fairOdd: number; // 100 / fairProbPercent
  oddLoss: number; // fairOdd - odd (positive means bookmaker cuts the payout)
  modelProbPercent: number | null;
  evPercent: number | null; // (modelProb * odd - 1) * 100
  potentialPayout: number; // stake * odd
  potentialProfit: number; // stake * (odd - 1)
  fairPayout: number; // stake * fairOdd
}

export type MarginQualityTier = 'arbitrage' | 'excellent' | 'good' | 'elevated' | 'high';

export interface MarginCalculationResult {
  isValid: boolean;
  errorMessage?: string;
  overroundPercent: number; // e.g., 104.82%
  marginPercent: number; // overround - 100 (e.g., +4.82%, negative if arbitrage)
  trueHoldPercent: number; // (1 - 100/overround) * 100 (actual commission share of stake)
  payoutRtpPercent: number; // 100 / overround * 100 (e.g., 95.40%)
  hiddenFeeAmount: number; // stake * (trueHoldPercent / 100)
  tier: MarginQualityTier;
  tierLabel: string;
  outcomes: MarginOutcomeEvaluation[];
  bestEvOutcome: MarginOutcomeEvaluation | null;
  verdict: string;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function getMatchDefaultOdds(match: MatchAnalysis): {
  threeWay: { homeWin: number; draw: number; awayWin: number };
  twoWay: { over25: number; under25: number };
  model1x2: { home: number; draw: number; away: number };
  modelOver25: { over: number; under: number };
} {
  const probs = match.outcomeProbabilities || calculateOutcomeProbabilities(match);

  const homeWin = match.odds?.homeWin && match.odds.homeWin > 1.01
    ? Number(match.odds.homeWin.toFixed(2))
    : Number(Math.max(1.12, 95 / Math.max(10, probs.homeWin)).toFixed(2));

  const draw = match.odds?.draw && match.odds.draw > 1.01
    ? Number(match.odds.draw.toFixed(2))
    : Number(Math.max(1.5, 95 / Math.max(10, probs.draw)).toFixed(2));

  const awayWin = match.odds?.awayWin && match.odds.awayWin > 1.01
    ? Number(match.odds.awayWin.toFixed(2))
    : Number(Math.max(1.12, 95 / Math.max(10, probs.awayWin)).toFixed(2));

  const overProb = Math.min(88, Math.max(18, match.metrics?.predTotalOver25 ?? 54));
  const underProb = 100 - overProb;

  const over25 = match.odds?.totalOver25 && match.odds.totalOver25 > 1.01
    ? Number(match.odds.totalOver25.toFixed(2))
    : Number(Math.max(1.12, 95 / overProb).toFixed(2));

  const under25 = match.odds?.totalUnder25 && match.odds.totalUnder25 > 1.01
    ? Number(match.odds.totalUnder25.toFixed(2))
    : Number(Math.max(1.12, 95 / underProb).toFixed(2));

  return {
    threeWay: { homeWin, draw, awayWin },
    twoWay: { over25, under25 },
    model1x2: {
      home: probs.homeWin,
      draw: probs.draw,
      away: probs.awayWin
    },
    modelOver25: {
      over: overProb,
      under: underProb
    }
  };
}

export function calculateMarketMargin(
  inputs: MarginOutcomeInput[],
  stake: number = 1000
): MarginCalculationResult {
  const safeStake = Number.isFinite(stake) && stake > 0 ? stake : 1000;

  if (inputs.length < 2) {
    return {
      isValid: false,
      errorMessage: 'Укажите минимум два исхода для расчёта маржи.',
      overroundPercent: 0,
      marginPercent: 0,
      trueHoldPercent: 0,
      payoutRtpPercent: 0,
      hiddenFeeAmount: 0,
      tier: 'good',
      tierLabel: 'Недостаточно данных',
      outcomes: [],
      bestEvOutcome: null,
      verdict: 'Введите корректные коэффициенты (> 1.00) для расчёта маржи.'
    };
  }

  for (const item of inputs) {
    if (!Number.isFinite(item.odd) || item.odd <= 1.0) {
      return {
        isValid: false,
        errorMessage: `Коэффициент для «${item.label}» должен быть больше 1.00.`,
        overroundPercent: 0,
        marginPercent: 0,
        trueHoldPercent: 0,
        payoutRtpPercent: 0,
        hiddenFeeAmount: 0,
        tier: 'good',
        tierLabel: 'Проверьте коэффициенты',
        outcomes: [],
        bestEvOutcome: null,
        verdict: 'Все коэффициенты должны превышать 1.00 для корректного вычисления маржи.'
      };
    }
  }

  const rawInvSum = inputs.reduce((acc, item) => acc + 1 / item.odd, 0);
  const overroundPercent = round2(rawInvSum * 100);
  const marginPercent = round2((rawInvSum - 1) * 100);
  const payoutRtpPercent = round2((1 / rawInvSum) * 100);
  const trueHoldPercent = round2((1 - 1 / rawInvSum) * 100);
  const hiddenFeeAmount = Math.round(safeStake * (trueHoldPercent / 100));

  let tier: MarginQualityTier;
  let tierLabel: string;

  if (marginPercent < 0) {
    tier = 'arbitrage';
    tierLabel = 'Отрицательная маржа (Вилка)';
  } else if (marginPercent <= 3.5) {
    tier = 'excellent';
    tierLabel = 'Отличная линия (низкая маржа)';
  } else if (marginPercent <= 5.5) {
    tier = 'good';
    tierLabel = 'Стандартная рыночная маржа';
  } else if (marginPercent <= 8.0) {
    tier = 'elevated';
    tierLabel = 'Повышенная маржа';
  } else {
    tier = 'high';
    tierLabel = 'Высокая маржа (дорогой рынок)';
  }

  const outcomes: MarginOutcomeEvaluation[] = inputs.map((item) => {
    const impliedProb = (1 / item.odd) * 100;
    const fairProb = (1 / item.odd / rawInvSum) * 100;
    const fairOdd = 100 / Math.max(0.1, fairProb);
    const modelProb =
      item.modelProbPercent !== undefined && item.modelProbPercent !== null
        ? item.modelProbPercent
        : null;
    const evPercent =
      modelProb !== null ? round2(((modelProb / 100) * item.odd - 1) * 100) : null;

    return {
      id: item.id,
      label: item.label,
      odd: round2(item.odd),
      impliedProbPercent: round2(impliedProb),
      fairProbPercent: round2(fairProb),
      fairOdd: round2(fairOdd),
      oddLoss: round2(fairOdd - item.odd),
      modelProbPercent: modelProb,
      evPercent,
      potentialPayout: Math.round(safeStake * item.odd),
      potentialProfit: Math.round(safeStake * (item.odd - 1)),
      fairPayout: Math.round(safeStake * fairOdd)
    };
  });

  const withEv = outcomes.filter((o) => o.evPercent !== null);
  const bestEvOutcome =
    withEv.length > 0
      ? [...withEv].sort((a, b) => (b.evPercent ?? -999) - (a.evPercent ?? -999))[0]
      : null;

  let verdict: string;
  if (tier === 'arbitrage') {
    const arbRoi = Math.abs(trueHoldPercent).toFixed(2);
    verdict = `Сумма обратных коэффициентов ниже 100% (${overroundPercent.toFixed(2)}%) — обнаружена арбитражная ситуация с гарантированной доходностью +${arbRoi}% при правильном распределении суммы ставки.`;
  } else if (tier === 'excellent') {
    verdict = `Очень выгодная линия: маржа составляет всего ${marginPercent.toFixed(2)}% (отдача ${payoutRtpPercent.toFixed(2)}%). Со ставки ${safeStake.toLocaleString('ru-RU')} ₽ скрытая комиссия букмекера составляет около ${hiddenFeeAmount.toLocaleString('ru-RU')} ₽.`;
  } else if (tier === 'good') {
    verdict = `Нормальная рыночная маржа ${marginPercent.toFixed(2)}% (отдача ${payoutRtpPercent.toFixed(2)}%). Для повышения долгосрочной выгоды сравнивайте отдельные исходы со справедливыми коэффициентами без маржи.`;
  } else if (tier === 'elevated') {
    verdict = `Повышенная комиссия букмекера — ${marginPercent.toFixed(2)}% (отдача ${payoutRtpPercent.toFixed(2)}%, переплата ~${hiddenFeeAmount.toLocaleString('ru-RU')} ₽ со ставки ${safeStake.toLocaleString('ru-RU')} ₽). Рекомендуется проверить альтернативных букмекеров.`;
  } else {
    verdict = `Невыгодная линия с высокой маржой ${marginPercent.toFixed(2)}% (отдача всего ${payoutRtpPercent.toFixed(2)}%). Коэффициенты существенно занижены относительно справедливых значений — лучше искать лучшую котировку.`;
  }

  if (bestEvOutcome && bestEvOutcome.evPercent !== null && bestEvOutcome.evPercent >= 2) {
    verdict += ` По модели MatchPulse положительный перевес (+${bestEvOutcome.evPercent.toFixed(1)}% EV) наблюдается на исходе «${bestEvOutcome.label}».`;
  }

  return {
    isValid: true,
    overroundPercent,
    marginPercent,
    trueHoldPercent,
    payoutRtpPercent,
    hiddenFeeAmount,
    tier,
    tierLabel,
    outcomes,
    bestEvOutcome,
    verdict
  };
}
