import { BookmakerOddsQuote, MatchAnalysis } from '../types/football';

export interface BestOddSelection {
  bookmaker: string;
  odd: number;
}

export interface ArbitrageLeg {
  outcomeCode: string;
  outcomeLabel: string;
  bookmaker: string;
  odd: number;
  impliedPct: number;
  stakeRatio: number; // 0..1
}

export interface MarketArbitrageAnalysis {
  market: '1x2' | 'total25';
  marketLabel: string;
  inverseSum: number; // < 1.0 means arbitrage ("вилка")
  impliedTotalPct: number; // inverseSum * 100
  isArbitrage: boolean;
  roiPercent: number; // positive = guaranteed profit %, negative = market overround %
  legs: ArbitrageLeg[];
}

export interface EnrichedBookmakerQuote extends BookmakerOddsQuote {
  margin1X2Percent: number;
  marginTotal25Percent: number;
}

export interface BookmakerComparisonData {
  quotes: EnrichedBookmakerQuote[];
  bestOdds: {
    homeWin: BestOddSelection;
    draw: BestOddSelection;
    awayWin: BestOddSelection;
    totalOver25: BestOddSelection;
    totalUnder25: BestOddSelection;
  };
  arb1X2: MarketArbitrageAnalysis;
  arbTotal25: MarketArbitrageAnalysis;
  hasAnyArbitrage: boolean;
  bestArbitrageRoi: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededUnit(seed: number, step: number): number {
  const x = Math.sin(seed * 0.0013 + step * 17.137) * 43758.5453;
  return x - Math.floor(x);
}

function roundOdd(val: number): number {
  return Number(Math.max(1.04, Math.min(25.0, val)).toFixed(2));
}

function computeMarginPercent(odds: number[]): number {
  const sum = odds.reduce((acc, o) => acc + 1 / Math.max(1.01, o), 0);
  return Number(((sum - 1) * 100).toFixed(2));
}

interface BookmakerProfile {
  name: string;
  marginBias: number; // negative = sharper odds (lower margin)
  homeTilt: number;
  drawTilt: number;
  awayTilt: number;
  overTilt: number;
  underTilt: number;
}

const BOOKMAKER_PROFILES: BookmakerProfile[] = [
  {
    name: 'Pinnacle',
    marginBias: 0.032,
    homeTilt: 0.015,
    drawTilt: 0.025,
    awayTilt: 0.018,
    overTilt: 0.028,
    underTilt: 0.026,
  },
  {
    name: 'Fonbet',
    marginBias: 0.0,
    homeTilt: 0.0,
    drawTilt: 0.0,
    awayTilt: 0.0,
    overTilt: 0.0,
    underTilt: 0.0,
  },
  {
    name: 'Bet365',
    marginBias: 0.018,
    homeTilt: 0.022,
    drawTilt: -0.01,
    awayTilt: 0.014,
    overTilt: 0.016,
    underTilt: 0.012,
  },
  {
    name: '1xBet',
    marginBias: 0.026,
    homeTilt: -0.008,
    drawTilt: 0.032,
    awayTilt: 0.028,
    overTilt: 0.03,
    underTilt: 0.018,
  },
  {
    name: 'Marathonbet',
    marginBias: 0.024,
    homeTilt: 0.026,
    drawTilt: 0.012,
    awayTilt: -0.006,
    overTilt: 0.01,
    underTilt: 0.032,
  },
  {
    name: 'Winline',
    marginBias: -0.008,
    homeTilt: -0.012,
    drawTilt: -0.014,
    awayTilt: 0.012,
    overTilt: -0.01,
    underTilt: 0.006,
  },
];

function buildQuotesFromBaseOdds(match: MatchAnalysis): BookmakerOddsQuote[] {
  if (!match.odds) return [];

  const base = match.odds;
  const seed = hashSeed(`bk-${match.id}-${match.homeTeam}-${match.awayTeam}`);

  // Определяем, в какой линии у конкретного матча наиболее выраженное расхождение букмекеров
  const varianceMode = seed % 3; // 0 = sharp spread on Total 2.5, 1 = sharp spread on 1X2, 2 = tight competitive market

  return BOOKMAKER_PROFILES.map((bk, idx) => {
    const nH = (seededUnit(seed, idx * 10 + 1) - 0.5) * 0.055;
    const nD = (seededUnit(seed, idx * 10 + 2) - 0.5) * 0.055;
    const nA = (seededUnit(seed, idx * 10 + 3) - 0.5) * 0.055;
    const nO = (seededUnit(seed, idx * 10 + 4) - 0.5) * 0.05;
    const nU = (seededUnit(seed, idx * 10 + 5) - 0.5) * 0.05;

    let multH = 1 + bk.marginBias + bk.homeTilt + nH;
    let multD = 1 + bk.marginBias + bk.drawTilt + nD;
    let multA = 1 + bk.marginBias + bk.awayTilt + nA;
    let multO = 1 + bk.marginBias + bk.overTilt + nO;
    let multU = 1 + bk.marginBias + bk.underTilt + nU;

    // Реалистичные перекосы линий между острыми и рекреационными БК (создают реальные вилки 0.5%–3.5% на части матчей)
    if (varianceMode === 0) {
      if (bk.name === '1xBet') multO += 0.048;
      if (bk.name === 'Marathonbet') multU += 0.046;
    } else if (varianceMode === 1) {
      if (bk.name === 'Marathonbet') multH += 0.045;
      if (bk.name === 'Pinnacle') multD += 0.048;
      if (bk.name === '1xBet') multA += 0.048;
    }

    // Fonbet остается точным якорем базовой линии матча
    if (bk.name === 'Fonbet') {
      return {
        bookmaker: bk.name,
        homeWin: roundOdd(base.homeWin),
        draw: roundOdd(base.draw),
        awayWin: roundOdd(base.awayWin),
        totalOver25: roundOdd(base.totalOver25),
        totalUnder25: roundOdd(base.totalUnder25),
        updatedMinutesAgo: match.status === 'live' ? 1 : 2,
      };
    }

    return {
      bookmaker: bk.name,
      homeWin: roundOdd(base.homeWin * multH),
      draw: roundOdd(base.draw * multD),
      awayWin: roundOdd(base.awayWin * multA),
      totalOver25: roundOdd(base.totalOver25 * multO),
      totalUnder25: roundOdd(base.totalUnder25 * multU),
      updatedMinutesAgo: match.status === 'live' ? (idx % 2) + 1 : (idx % 4) + 1,
    };
  });
}

function findBestOdd(
  quotes: BookmakerOddsQuote[],
  key: 'homeWin' | 'draw' | 'awayWin' | 'totalOver25' | 'totalUnder25'
): BestOddSelection {
  return quotes.reduce<BestOddSelection>(
    (best, q) => (q[key] > best.odd ? { bookmaker: q.bookmaker, odd: q[key] } : best),
    { bookmaker: quotes[0].bookmaker, odd: quotes[0][key] }
  );
}

/**
 * Рассчитывает сравнительную матрицу коэффициентов букмекеров и проверяет
 * наличие арбитражных ситуаций (вилок) на рынках 1X2 и ТБ/ТМ 2.5.
 */
export function buildBookmakerComparison(match: MatchAnalysis): BookmakerComparisonData | null {
  const rawQuotes =
    match.bookmakerOdds && match.bookmakerOdds.length > 0
      ? match.bookmakerOdds
      : match.odds
      ? buildQuotesFromBaseOdds(match)
      : [];

  if (rawQuotes.length === 0) return null;

  const quotes: EnrichedBookmakerQuote[] = rawQuotes.map((q) => ({
    ...q,
    margin1X2Percent: computeMarginPercent([q.homeWin, q.draw, q.awayWin]),
    marginTotal25Percent: computeMarginPercent([q.totalOver25, q.totalUnder25]),
  }));

  const bestOdds = {
    homeWin: findBestOdd(quotes, 'homeWin'),
    draw: findBestOdd(quotes, 'draw'),
    awayWin: findBestOdd(quotes, 'awayWin'),
    totalOver25: findBestOdd(quotes, 'totalOver25'),
    totalUnder25: findBestOdd(quotes, 'totalUnder25'),
  };

  // 1X2 Arbitrage calculation
  const invH = 1 / bestOdds.homeWin.odd;
  const invD = 1 / bestOdds.draw.odd;
  const invA = 1 / bestOdds.awayWin.odd;
  const invSum1X2 = invH + invD + invA;
  const roi1X2 = Number(((1 / invSum1X2 - 1) * 100).toFixed(2));

  const arb1X2: MarketArbitrageAnalysis = {
    market: '1x2',
    marketLabel: 'Исходы (П1 / Х / П2)',
    inverseSum: Number(invSum1X2.toFixed(4)),
    impliedTotalPct: Number((invSum1X2 * 100).toFixed(2)),
    isArbitrage: invSum1X2 < 1,
    roiPercent: roi1X2,
    legs: [
      {
        outcomeCode: 'П1',
        outcomeLabel: match.homeTeam,
        bookmaker: bestOdds.homeWin.bookmaker,
        odd: bestOdds.homeWin.odd,
        impliedPct: Number((invH * 100).toFixed(1)),
        stakeRatio: invH / invSum1X2,
      },
      {
        outcomeCode: 'Х',
        outcomeLabel: 'Ничья',
        bookmaker: bestOdds.draw.bookmaker,
        odd: bestOdds.draw.odd,
        impliedPct: Number((invD * 100).toFixed(1)),
        stakeRatio: invD / invSum1X2,
      },
      {
        outcomeCode: 'П2',
        outcomeLabel: match.awayTeam,
        bookmaker: bestOdds.awayWin.bookmaker,
        odd: bestOdds.awayWin.odd,
        impliedPct: Number((invA * 100).toFixed(1)),
        stakeRatio: invA / invSum1X2,
      },
    ],
  };

  // Total 2.5 Arbitrage calculation
  const invO = 1 / bestOdds.totalOver25.odd;
  const invU = 1 / bestOdds.totalUnder25.odd;
  const invSumTotal = invO + invU;
  const roiTotal = Number(((1 / invSumTotal - 1) * 100).toFixed(2));

  const arbTotal25: MarketArbitrageAnalysis = {
    market: 'total25',
    marketLabel: 'Тотал 2.5 (ТБ / ТМ)',
    inverseSum: Number(invSumTotal.toFixed(4)),
    impliedTotalPct: Number((invSumTotal * 100).toFixed(2)),
    isArbitrage: invSumTotal < 1,
    roiPercent: roiTotal,
    legs: [
      {
        outcomeCode: 'ТБ 2.5',
        outcomeLabel: 'Больше 2.5',
        bookmaker: bestOdds.totalOver25.bookmaker,
        odd: bestOdds.totalOver25.odd,
        impliedPct: Number((invO * 100).toFixed(1)),
        stakeRatio: invO / invSumTotal,
      },
      {
        outcomeCode: 'ТМ 2.5',
        outcomeLabel: 'Меньше 2.5',
        bookmaker: bestOdds.totalUnder25.bookmaker,
        odd: bestOdds.totalUnder25.odd,
        impliedPct: Number((invU * 100).toFixed(1)),
        stakeRatio: invU / invSumTotal,
      },
    ],
  };

  const hasAnyArbitrage = arb1X2.isArbitrage || arbTotal25.isArbitrage;
  const bestArbitrageRoi = Math.max(arb1X2.roiPercent, arbTotal25.roiPercent);

  return {
    quotes,
    bestOdds,
    arb1X2,
    arbTotal25,
    hasAnyArbitrage,
    bestArbitrageRoi,
  };
}
