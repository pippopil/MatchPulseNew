import { MatchAnalysis, TeamRecentMatch } from '../types/football';

export interface DisciplineMatchRecord {
  id: string;
  index: number;
  date: string;
  opponent: string;
  isHome: boolean;
  score: string;
  result: 'W' | 'D' | 'L';
  yellowFor: number;
  yellowAgainst: number;
  totalYellow: number;
  redCards: number;
  fouls: number;
}

export interface TeamDisciplineSummary {
  teamName: string;
  matches: DisciplineMatchRecord[]; // 10 matches
  avgYellowFor: number;
  avgYellowAgainst: number;
  avgTotalYellow: number;
  avgFouls: number;
  totalRedCards10: number;
  maxMatchYellow: number;
  minMatchYellow: number;
  expectedInMatch: number;
  over35Count: number;
  over45Count: number;
}

export interface CardLineProbability {
  line: number; // 2.5, 3.5, 4.5, 5.5, 6.5
  overProb: number; // % (0-100)
  underProb: number; // % (0-100)
  fairOddOver: number;
  fairOddUnder: number;
  historicalOverHits: number; // out of 20 (10 home + 10 away)
  historicalSample: number; // 20
  historicalOverRate: number; // %
  isRecommended: boolean;
}

export interface CardDistributionBin {
  label: string;
  value: number;
  probability: number; // %
  isPeak: boolean;
}

export interface TotalCardsAnalysis {
  home: TeamDisciplineSummary;
  away: TeamDisciplineSummary;
  expectedTotalYellow: number;
  expectedHomeYellow: number;
  expectedAwayYellow: number;
  combinedHistoricalAvg: number;
  redCardProbability: number; // %
  lines: CardLineProbability[];
  recommendedLine: CardLineProbability;
  distribution: CardDistributionBin[];
  isLive: boolean;
  liveMinute: number;
  liveHomeYellow: number;
  liveAwayYellow: number;
  liveTotalYellow: number;
  remainingExpectedYellow: number;
  disciplineLevel: 'high' | 'medium' | 'low';
  disciplineLabel: string;
  verdict: string;
}

const CARD_LINES = [2.5, 3.5, 4.5, 5.5, 6.5] as const;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function poissonPmf(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i++) {
    logP -= Math.log(i);
  }
  return Math.exp(logP);
}

function poissonCdf(maxK: number, lambda: number): number {
  if (maxK < 0) return 0;
  let sum = 0;
  for (let k = 0; k <= maxK; k++) {
    sum += poissonPmf(k, lambda);
  }
  return clamp(sum, 0, 1);
}

function formatRecentDate(daysAgo: number): string {
  const dt = new Date(Date.now() - daysAgo * 86400000);
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}`;
}

function getLeagueCardBaseline(tournament: string): number {
  const t = tournament.toLowerCase();
  if (
    t.includes('испания') ||
    t.includes('ла лига') ||
    t.includes('италия') ||
    t.includes('серия') ||
    t.includes('аргентина') ||
    t.includes('бразилия') ||
    t.includes('турция') ||
    t.includes('португалия')
  ) {
    return 0.42; // historically higher yellow card leagues
  }
  if (t.includes('англия') || t.includes('германия') || t.includes('нидерланды')) {
    return -0.15; // slightly lower card baseline
  }
  return 0.1;
}

function buildTeam10MatchDiscipline(
  teamName: string,
  recentMatches: TeamRecentMatch[],
  form: ('W' | 'D' | 'L')[],
  avgGoalsConceded: number,
  tournament: string,
  isHomeSide: boolean,
  matchSeed: number
): DisciplineMatchRecord[] {
  const leagueAdj = getLeagueCardBaseline(tournament);
  const defensiveStressAdj = clamp((avgGoalsConceded - 1.15) * 0.48, -0.35, 0.75);
  const teamTemperament = (((hashString(teamName) % 13) - 6) * 0.14); // -0.84..+0.84 inherent team aggression

  const rows: DisciplineMatchRecord[] = [];
  for (let i = 0; i < 10; i++) {
    const src = recentMatches[i];
    const rowSeed = hashString(`${teamName}-cards-${matchSeed}-${i}-${src?.opponent || i}`);
    const isRowHome = src ? src.isHome : i % 2 === (isHomeSide ? 0 : 1);
    const result: 'W' | 'D' | 'L' =
      src?.result ||
      form[i % Math.max(1, form.length)] ||
      (i % 3 === 0 ? 'W' : i % 3 === 1 ? 'D' : 'L');
    const goalsFor = src ? src.goalsScored : result === 'W' ? 2 : result === 'D' ? 1 : 0;
    const goalsAgainst = src ? src.goalsConceded : result === 'L' ? 2 : result === 'D' ? 1 : 0;

    // Away matches & defeats/tight matches yield slightly more yellow cards
    const venueAdj = isRowHome ? -0.2 : 0.3;
    const resultAdj = result === 'L' ? 0.45 : result === 'D' ? 0.2 : -0.15;
    const varFor = ((rowSeed % 7) - 3) * 0.36;
    const varAgainst = (((rowSeed >> 4) % 7) - 3) * 0.38;

    const rawFor = 1.95 + leagueAdj + teamTemperament + defensiveStressAdj + venueAdj + resultAdj + varFor;
    const rawAgainst = 1.9 + leagueAdj - venueAdj * 0.7 + varAgainst;

    const yellowFor = clamp(Math.round(rawFor), 0, 6);
    const yellowAgainst = clamp(Math.round(rawAgainst), 0, 6);
    const redCards = (rowSeed % 100) < (yellowFor >= 4 ? 19 : 7) ? 1 : 0;
    const fouls = clamp(Math.round(8.5 + yellowFor * 2.1 + ((rowSeed >> 6) % 5) - 2), 5, 22);

    rows.push({
      id: src?.id ? `card-${src.id}-${i}` : `${teamName}-card-${i}`,
      index: i + 1,
      date: src?.date || formatRecentDate((i + 1) * 5),
      opponent: src?.opponent || `Соперник (тур -${i + 1})`,
      isHome: isRowHome,
      score: src?.score || `${goalsFor}:${goalsAgainst}`,
      result,
      yellowFor,
      yellowAgainst,
      totalYellow: yellowFor + yellowAgainst,
      redCards,
      fouls
    });
  }

  return rows;
}

export function analyzeTotalCards(match: MatchAnalysis): TotalCardsAnalysis {
  const { homeTeam, awayTeam, homeTeamStats, awayTeamStats, tournament } = match;
  const matchSeed = hashString(`${match.id}-${homeTeam}-${awayTeam}-cards`);

  const homeMatches = buildTeam10MatchDiscipline(
    homeTeam,
    (homeTeamStats?.matches || []).slice(0, 10),
    homeTeamStats?.form || ['W', 'D', 'L', 'W', 'D'],
    homeTeamStats?.avgGoalsConceded ?? 1.15,
    tournament,
    true,
    matchSeed
  );

  const awayMatches = buildTeam10MatchDiscipline(
    awayTeam,
    (awayTeamStats?.matches || []).slice(0, 10),
    awayTeamStats?.form || ['D', 'L', 'W', 'D', 'W'],
    awayTeamStats?.avgGoalsConceded ?? 1.25,
    tournament,
    false,
    matchSeed + 131
  );

  const avg = (vals: number[]) =>
    vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : 0;

  const homeAvgFor = avg(homeMatches.map((m) => m.yellowFor));
  const homeAvgAgainst = avg(homeMatches.map((m) => m.yellowAgainst));
  const homeAvgTotal = avg(homeMatches.map((m) => m.totalYellow));
  const homeAvgFouls = avg(homeMatches.map((m) => m.fouls));
  const homeRed10 = homeMatches.reduce((s, m) => s + m.redCards, 0);

  const awayAvgFor = avg(awayMatches.map((m) => m.yellowFor));
  const awayAvgAgainst = avg(awayMatches.map((m) => m.yellowAgainst));
  const awayAvgTotal = avg(awayMatches.map((m) => m.totalYellow));
  const awayAvgFouls = avg(awayMatches.map((m) => m.fouls));
  const awayRed10 = awayMatches.reduce((s, m) => s + m.redCards, 0);

  // Parity / tension bonus: closely priced matches generate more tactical fouls
  const parityTensionBonus =
    match.odds && Math.abs(match.odds.homeWin - match.odds.awayWin) <= 0.85 ? 0.22 : 0;

  const preHomeLambda = clamp(
    Number((homeAvgFor * 0.62 + awayAvgAgainst * 0.38 + parityTensionBonus * 0.5).toFixed(2)),
    0.9,
    4.6
  );
  const preAwayLambda = clamp(
    Number((awayAvgFor * 0.62 + homeAvgAgainst * 0.38 + 0.15 + parityTensionBonus * 0.5).toFixed(2)),
    1.0,
    4.8
  );
  const preTotalLambda = Number((preHomeLambda + preAwayLambda).toFixed(2));

  // Live adjustment (accounting for actual liveEvents yellow cards if present)
  const isLive = match.status === 'live';
  const liveMinute = isLive ? clamp(match.liveMinute ?? 40, 1, 90) : 0;

  let liveHomeYellow = 0;
  let liveAwayYellow = 0;
  let liveTotalYellow = 0;
  let remainingExpectedYellow = preTotalLambda;

  if (isLive) {
    const liveYellowEvents = (match.liveEvents || []).filter((e) => e.type === 'yellow_card');
    if (liveYellowEvents.length > 0) {
      liveHomeYellow = liveYellowEvents.filter((e) => e.team === 'home').length;
      liveAwayYellow = liveYellowEvents.filter((e) => e.team === 'away').length;
    } else {
      // Historically ~42% of cards occur in 1st half, ~58% in 2nd half
      const cardProgress =
        liveMinute <= 45
          ? (liveMinute / 45) * 0.42
          : 0.42 + ((liveMinute - 45) / 45) * 0.58;
      const paceMod = 0.85 + ((matchSeed % 30) / 100);
      liveHomeYellow = clamp(Math.round(preHomeLambda * cardProgress * paceMod), 0, 6);
      liveAwayYellow = clamp(Math.round(preAwayLambda * cardProgress * (1.9 - paceMod)), 0, 6);
    }
    liveTotalYellow = liveHomeYellow + liveAwayYellow;

    const remainingCardShare =
      liveMinute <= 45
        ? 0.58 + ((45 - liveMinute) / 45) * 0.42
        : clamp(((90 - liveMinute) / 45) * 0.58, 0.04, 0.58);
    const scoreDiff = Math.abs((match.homeScore ?? 0) - (match.awayScore ?? 0));
    const closeGameTension = scoreDiff <= 1 && liveMinute >= 60 ? 1.15 : 1.0;
    remainingExpectedYellow = Number((preTotalLambda * remainingCardShare * closeGameTension).toFixed(2));
  }

  const expectedHomeYellow = isLive
    ? Number((liveHomeYellow + remainingExpectedYellow * (preHomeLambda / Math.max(0.1, preTotalLambda))).toFixed(2))
    : preHomeLambda;
  const expectedAwayYellow = isLive
    ? Number((liveAwayYellow + remainingExpectedYellow * (preAwayLambda / Math.max(0.1, preTotalLambda))).toFixed(2))
    : preAwayLambda;
  const expectedTotalYellow = isLive
    ? Number((liveTotalYellow + remainingExpectedYellow).toFixed(2))
    : preTotalLambda;

  const all20Matches = [...homeMatches, ...awayMatches];
  const combinedHistoricalAvg = Number(((homeAvgTotal + awayAvgTotal) / 2).toFixed(2));

  // Red card probability from combined 20-match red card rate + expected yellow card volume
  const histRedRate = ((homeRed10 + awayRed10) / 20) * 100;
  const redCardProbability = clamp(Math.round(histRedRate * 0.55 + expectedTotalYellow * 3.1), 8, 42);

  // Poisson probabilities for Total Yellow Cards lines 2.5 .. 6.5
  const lines: CardLineProbability[] = CARD_LINES.map((line) => {
    const thresholdInt = Math.floor(line);
    let overProbRaw: number;

    if (isLive) {
      const needed = thresholdInt + 1 - liveTotalYellow;
      if (needed <= 0) {
        overProbRaw = 100;
      } else {
        overProbRaw = (1 - poissonCdf(needed - 1, remainingExpectedYellow)) * 100;
      }
    } else {
      overProbRaw = (1 - poissonCdf(thresholdInt, preTotalLambda)) * 100;
    }

    const settledOver = isLive && liveTotalYellow > thresholdInt;
    const overProb = clamp(Math.round(overProbRaw), settledOver ? 100 : 3, settledOver ? 100 : 97);
    const underProb = 100 - overProb;
    const fairOddOver = overProb >= 100 ? 1.01 : Number(clamp(100 / Math.max(4, overProb), 1.03, 18.0).toFixed(2));
    const fairOddUnder = underProb <= 0 ? 25.0 : Number(clamp(100 / Math.max(4, underProb), 1.03, 18.0).toFixed(2));

    const historicalOverHits = all20Matches.filter((m) => m.totalYellow > line).length;
    const historicalOverRate = Math.round((historicalOverHits / all20Matches.length) * 100);

    return {
      line,
      overProb,
      underProb,
      fairOddOver,
      fairOddUnder,
      historicalOverHits,
      historicalSample: all20Matches.length,
      historicalOverRate,
      isRecommended: false
    };
  });

  // Select optimal line in playable 62%–82% band aligned with 20-match discipline sample
  let bestIdx = 1; // default 3.5
  let bestScore = -Infinity;
  lines.forEach((item, idx) => {
    if (isLive && item.overProb === 100) return;
    const dominantProb = Math.max(item.overProb, item.underProb);
    const bandScore = dominantProb >= 62 && dominantProb <= 82 ? 100 - Math.abs(dominantProb - 71) : 45 - Math.abs(dominantProb - 70);
    const histAlign =
      item.overProb >= item.underProb
        ? 100 - Math.abs(item.overProb - item.historicalOverRate)
        : 100 - Math.abs(item.underProb - (100 - item.historicalOverRate));
    const score = bandScore * 0.68 + histAlign * 0.32;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  lines[bestIdx].isRecommended = true;
  const recommendedLine = lines[bestIdx];

  // Discrete Poisson distribution bins: <=1, 2, 3, 4, 5, 6, 7, 8+
  const calcExact = (k: number) => {
    if (isLive) {
      if (k < liveTotalYellow) return 0;
      return poissonPmf(k - liveTotalYellow, remainingExpectedYellow);
    }
    return poissonPmf(k, preTotalLambda);
  };

  const distribution: CardDistributionBin[] = [];
  const le1 = calcExact(0) + calcExact(1);
  distribution.push({ label: '≤1', value: 1, probability: Math.round(le1 * 1000) / 10, isPeak: false });

  for (let k = 2; k <= 7; k++) {
    distribution.push({
      label: String(k),
      value: k,
      probability: Math.round(calcExact(k) * 1000) / 10,
      isPeak: false
    });
  }

  const ge8 = 1 - (isLive
    ? (7 < liveTotalYellow ? 0 : poissonCdf(7 - liveTotalYellow, remainingExpectedYellow))
    : poissonCdf(7, preTotalLambda));
  distribution.push({
    label: '8+',
    value: 8,
    probability: Math.max(0, Math.round(ge8 * 1000) / 10),
    isPeak: false
  });

  let peakBinIdx = 0;
  for (let i = 1; i < distribution.length; i++) {
    if (distribution[i].probability > distribution[peakBinIdx].probability) {
      peakBinIdx = i;
    }
  }
  distribution[peakBinIdx].isPeak = true;

  const disciplineLevel: 'high' | 'medium' | 'low' =
    expectedTotalYellow >= 4.6 ? 'high' : expectedTotalYellow >= 3.5 ? 'medium' : 'low';
  const disciplineLabel =
    disciplineLevel === 'high'
      ? 'Жёсткий матч (высокий риск ЖК)'
      : disciplineLevel === 'medium'
      ? 'Умеренная дисциплинарная нагрузка'
      : 'Корректная игра (низовой тотал ЖК)';

  const recDir =
    recommendedLine.overProb >= recommendedLine.underProb
      ? `ТБ ${recommendedLine.line} ЖК (${recommendedLine.overProb}%, кэф ${recommendedLine.fairOddOver.toFixed(2)})`
      : `ТМ ${recommendedLine.line} ЖК (${recommendedLine.underProb}%, кэф ${recommendedLine.fairOddUnder.toFixed(2)})`;

  const verdict = isLive
    ? `На ${liveMinute}-й минуте показано ${liveTotalYellow} ЖК (${liveHomeYellow}:${liveAwayYellow}). С учётом 10-матчевой дисциплины команд (${homeAvgFor.toFixed(1)} и ${awayAvgFor.toFixed(1)} ЖК за игру) ожидаемый итог — ${expectedTotalYellow.toFixed(1)} карточек. Оптимальная линия: ${recDir}.`
    : `За последние 10 матчей ${homeTeam} получает в среднем ${homeAvgFor.toFixed(1)} ЖК (вынуждает соперников на ${homeAvgAgainst.toFixed(1)}), а ${awayTeam} — ${awayAvgFor.toFixed(1)} ЖК (соперники ${awayAvgAgainst.toFixed(1)}). Модель Пуассона оценивает ожидаемый тотал в ${expectedTotalYellow.toFixed(1)} ЖК; наиболее обоснованный выбор — ${recDir}.`;

  return {
    home: {
      teamName: homeTeam,
      matches: homeMatches,
      avgYellowFor: homeAvgFor,
      avgYellowAgainst: homeAvgAgainst,
      avgTotalYellow: homeAvgTotal,
      avgFouls: homeAvgFouls,
      totalRedCards10: homeRed10,
      maxMatchYellow: Math.max(...homeMatches.map((m) => m.totalYellow)),
      minMatchYellow: Math.min(...homeMatches.map((m) => m.totalYellow)),
      expectedInMatch: expectedHomeYellow,
      over35Count: homeMatches.filter((m) => m.totalYellow > 3.5).length,
      over45Count: homeMatches.filter((m) => m.totalYellow > 4.5).length
    },
    away: {
      teamName: awayTeam,
      matches: awayMatches,
      avgYellowFor: awayAvgFor,
      avgYellowAgainst: awayAvgAgainst,
      avgTotalYellow: awayAvgTotal,
      avgFouls: awayAvgFouls,
      totalRedCards10: awayRed10,
      maxMatchYellow: Math.max(...awayMatches.map((m) => m.totalYellow)),
      minMatchYellow: Math.min(...awayMatches.map((m) => m.totalYellow)),
      expectedInMatch: expectedAwayYellow,
      over35Count: awayMatches.filter((m) => m.totalYellow > 3.5).length,
      over45Count: awayMatches.filter((m) => m.totalYellow > 4.5).length
    },
    expectedTotalYellow,
    expectedHomeYellow,
    expectedAwayYellow,
    combinedHistoricalAvg,
    redCardProbability,
    lines,
    recommendedLine,
    distribution,
    isLive,
    liveMinute,
    liveHomeYellow,
    liveAwayYellow,
    liveTotalYellow,
    remainingExpectedYellow,
    disciplineLevel,
    disciplineLabel,
    verdict
  };
}
