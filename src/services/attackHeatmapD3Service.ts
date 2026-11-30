import { MatchAnalysis } from '../types/football';

export interface AttackSamplePoint {
  x: number; // 0..100 (left goal -> right goal)
  y: number; // 0..100 (top touchline -> bottom touchline)
  weight: number; // 0.3..1.5
  team: 'home' | 'away';
}

export interface AttackZoneCell {
  id: string;
  col: number; // 0..5 (left to right)
  row: number; // 0..2 (0 = top flank, 1 = center, 2 = bottom flank)
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  zoneLabel: string;
  corridorLabel: string;
  homeIntensity: number; // 0..100
  awayIntensity: number; // 0..100
  combinedIntensity: number; // 0..100
  homeAttacks: number;
  awayAttacks: number;
  homeShots: number;
  awayShots: number;
  homeXG: number;
  awayXG: number;
  dominantTeam: 'home' | 'away' | 'balanced';
}

export interface TeamAttackChannelSummary {
  teamName: string;
  leftFlankPct: number;
  centerPct: number;
  rightFlankPct: number;
  totalAttacks: number;
  finalThirdEntries: number;
  peakZoneLabel: string;
  peakIntensity: number;
}

export interface AttackHeatmapD3Data {
  homeSamples: AttackSamplePoint[];
  awaySamples: AttackSamplePoint[];
  cells: AttackZoneCell[];
  homeSummary: TeamAttackChannelSummary;
  awaySummary: TeamAttackChannelSummary;
  maxCellIntensity: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function prng(seed: number, index: number): number {
  const x = Math.sin(seed * 0.0017 + index * 19.3171) * 43758.5453;
  return x - Math.floor(x);
}

function gaussianOffset(seed: number, index: number): number {
  // Approximate Box-Muller using deterministic prng
  const u1 = Math.max(0.0001, prng(seed, index * 2 + 1));
  const u2 = prng(seed, index * 2 + 2);
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const COLUMN_NAMES = [
  'Штрафная хозяев',
  'Зона выхода хозяев',
  'Центр (половина хозяев)',
  'Центр (половина гостей)',
  'Подступы к штрафной гостей',
  'Штрафная гостей',
];

const CORRIDOR_NAMES = ['Верхний фланг', 'Центральный коридор', 'Нижний фланг'];

/**
 * Генерирует пространственные выборки атак (для D3 KDE-контуров) и матрицу 6×3
 * интенсивности атак обеих команд на основе статистики матча.
 */
export function generateAttackHeatmapD3Data(match: MatchAnalysis): AttackHeatmapD3Data {
  const seed = hashSeed(`d3-heatmap-${match.id}-${match.homeTeam}-${match.awayTeam}`);

  const homeAvgScored = match.homeTeamStats?.avgGoalsScored ?? 1.6;
  const awayAvgScored = match.awayTeamStats?.avgGoalsScored ?? 1.3;
  const homePoss = match.pressureData?.homePossession ?? Math.round(clamp(50 + (homeAvgScored - awayAvgScored) * 7, 36, 66));
  const awayPoss = 100 - homePoss;

  const homeDangerousBase =
    match.pressureData?.homeDangerousAttacks ?? Math.round(22 + homeAvgScored * 10 + (seed % 12));
  const awayDangerousBase =
    match.pressureData?.awayDangerousAttacks ?? Math.round(18 + awayAvgScored * 10 + ((seed * 3) % 12));

  // Tactical flank affinities per team (deterministic per match)
  const homeTopBias = 0.25 + prng(seed, 11) * 0.24; // left wing for home attacking -> right
  const homeBotBias = 0.25 + prng(seed, 12) * 0.24; // right wing for home attacking -> right
  const homeMidBias = Math.max(0.24, 1 - homeTopBias - homeBotBias);
  const homeNorm = homeTopBias + homeMidBias + homeBotBias;
  const hWeights = [homeTopBias / homeNorm, homeMidBias / homeNorm, homeBotBias / homeNorm];

  const awayTopBias = 0.24 + prng(seed, 21) * 0.25;
  const awayBotBias = 0.24 + prng(seed, 22) * 0.25;
  const awayMidBias = Math.max(0.24, 1 - awayTopBias - awayBotBias);
  const awayNorm = awayTopBias + awayMidBias + awayBotBias;
  const aWeights = [awayTopBias / awayNorm, awayMidBias / awayNorm, awayBotBias / awayNorm];

  // Home attacks left -> right (peaks around x=66..92)
  // Away attacks right -> left (peaks around x=8..34)
  const homeClusters = [
    { cx: 88, cy: 50, sx: 8.5, sy: 13.5, count: Math.round(34 * (0.7 + hWeights[1])) }, // opponent penalty box
    { cx: 79, cy: 19, sx: 11.5, sy: 10.5, count: Math.round(32 * (0.65 + hWeights[0])) }, // upper wing (left wing for home)
    { cx: 79, cy: 81, sx: 11.5, sy: 10.5, count: Math.round(32 * (0.65 + hWeights[2])) }, // lower wing (right wing for home)
    { cx: 66, cy: 48, sx: 12.5, sy: 16.5, count: Math.round(28 * (homePoss / 50)) }, // zone 14 / edge of box
    { cx: 52, cy: 50, sx: 14.0, sy: 22.0, count: Math.round(18 * (homePoss / 50)) }, // midfield progression
  ];

  const awayClusters = [
    { cx: 12, cy: 50, sx: 8.5, sy: 13.5, count: Math.round(32 * (0.7 + aWeights[1])) }, // home penalty box
    { cx: 21, cy: 19, sx: 11.5, sy: 10.5, count: Math.round(30 * (0.65 + aWeights[0])) }, // upper wing (right wing for away)
    { cx: 21, cy: 81, sx: 11.5, sy: 10.5, count: Math.round(30 * (0.65 + aWeights[2])) }, // lower wing (left wing for away)
    { cx: 34, cy: 52, sx: 12.5, sy: 16.5, count: Math.round(26 * (awayPoss / 50)) }, // edge of home box
    { cx: 48, cy: 50, sx: 14.0, sy: 22.0, count: Math.round(16 * (awayPoss / 50)) }, // midfield transition
  ];

  const homeScaleFactor = clamp((homeAvgScored + (match.homeScore ?? 0) * 0.35) / 1.85, 0.72, 1.38);
  const awayScaleFactor = clamp((awayAvgScored + (match.awayScore ?? 0) * 0.35) / 1.75, 0.68, 1.35);

  const homeSamples: AttackSamplePoint[] = [];
  let sampleIdx = 100;
  homeClusters.forEach((cluster) => {
    const n = Math.max(8, Math.round(cluster.count * homeScaleFactor));
    for (let i = 0; i < n; i++) {
      sampleIdx += 1;
      const x = clamp(cluster.cx + gaussianOffset(seed, sampleIdx) * cluster.sx, 3, 98);
      const y = clamp(cluster.cy + gaussianOffset(seed + 71, sampleIdx) * cluster.sy, 4, 96);
      const weight = clamp(0.65 + (x / 100) * 0.65 + prng(seed, sampleIdx) * 0.25, 0.4, 1.5);
      homeSamples.push({ x, y, weight, team: 'home' });
    }
  });

  const awaySamples: AttackSamplePoint[] = [];
  sampleIdx = 5000;
  awayClusters.forEach((cluster) => {
    const n = Math.max(8, Math.round(cluster.count * awayScaleFactor));
    for (let i = 0; i < n; i++) {
      sampleIdx += 1;
      const x = clamp(cluster.cx + gaussianOffset(seed + 137, sampleIdx) * cluster.sx, 2, 97);
      const y = clamp(cluster.cy + gaussianOffset(seed + 211, sampleIdx) * cluster.sy, 4, 96);
      const weight = clamp(0.65 + ((100 - x) / 100) * 0.65 + prng(seed, sampleIdx) * 0.25, 0.4, 1.5);
      awaySamples.push({ x, y, weight, team: 'away' });
    }
  });

  // Aggregate samples into a crisp 6 x 3 tactical zone matrix
  const rawHomeGrid = Array.from({ length: 18 }, () => 0);
  const rawAwayGrid = Array.from({ length: 18 }, () => 0);

  for (const pt of homeSamples) {
    const col = Math.min(5, Math.max(0, Math.floor((pt.x / 100) * 6)));
    const row = Math.min(2, Math.max(0, Math.floor((pt.y / 100) * 3)));
    rawHomeGrid[row * 6 + col] += pt.weight;
  }

  for (const pt of awaySamples) {
    const col = Math.min(5, Math.max(0, Math.floor((pt.x / 100) * 6)));
    const row = Math.min(2, Math.max(0, Math.floor((pt.y / 100) * 3)));
    rawAwayGrid[row * 6 + col] += pt.weight;
  }

  const maxRaw = Math.max(
    1,
    ...rawHomeGrid,
    ...rawAwayGrid
  );

  const totalRawHome = Math.max(1, rawHomeGrid.reduce((s, v) => s + v, 0));
  const totalRawAway = Math.max(1, rawAwayGrid.reduce((s, v) => s + v, 0));

  const cells: AttackZoneCell[] = [];
  let maxCellIntensity = 0;

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const idx = row * 6 + col;
      const homeIntensity = Math.round(clamp((rawHomeGrid[idx] / maxRaw) * 96, 4, 98));
      const awayIntensity = Math.round(clamp((rawAwayGrid[idx] / maxRaw) * 96, 4, 98));
      const combinedIntensity = Math.max(homeIntensity, awayIntensity);
      maxCellIntensity = Math.max(maxCellIntensity, combinedIntensity);

      const homeAttacks = Math.max(1, Math.round((rawHomeGrid[idx] / totalRawHome) * homeDangerousBase));
      const awayAttacks = Math.max(1, Math.round((rawAwayGrid[idx] / totalRawAway) * awayDangerousBase));

      // Shots occur predominantly in attacking third
      const homeShotFactor = col === 5 ? 0.38 : col === 4 ? 0.16 : col === 3 ? 0.04 : 0;
      const awayShotFactor = col === 0 ? 0.38 : col === 1 ? 0.16 : col === 2 ? 0.04 : 0;
      const homeShots = Math.round(homeAttacks * homeShotFactor);
      const awayShots = Math.round(awayAttacks * awayShotFactor);

      const homeXG = Number((homeShots * (row === 1 ? 0.19 : 0.11)).toFixed(2));
      const awayXG = Number((awayShots * (row === 1 ? 0.19 : 0.11)).toFixed(2));

      const dominantTeam: 'home' | 'away' | 'balanced' =
        homeIntensity > awayIntensity + 8
          ? 'home'
          : awayIntensity > homeIntensity + 8
          ? 'away'
          : 'balanced';

      cells.push({
        id: `cell-${row}-${col}`,
        col,
        row,
        x0: (col / 6) * 100,
        x1: ((col + 1) / 6) * 100,
        y0: (row / 3) * 100,
        y1: ((row + 1) / 3) * 100,
        zoneLabel: COLUMN_NAMES[col],
        corridorLabel: CORRIDOR_NAMES[row],
        homeIntensity,
        awayIntensity,
        combinedIntensity,
        homeAttacks,
        awayAttacks,
        homeShots,
        awayShots,
        homeXG,
        awayXG,
        dominantTeam,
      });
    }
  }

  // Channel distribution for Home (attacks left -> right: row 0 = Left flank, row 1 = Center, row 2 = Right flank)
  const homeRowSums = [0, 0, 0];
  const awayRowSums = [0, 0, 0];
  let homeFinalThird = 0;
  let awayFinalThird = 0;

  let peakHomeCell = cells[0];
  let peakAwayCell = cells[0];

  for (const c of cells) {
    if (c.col >= 3) homeRowSums[c.row] += c.homeIntensity;
    if (c.col <= 2) awayRowSums[c.row] += c.awayIntensity;
    if (c.col >= 4) homeFinalThird += c.homeAttacks;
    if (c.col <= 1) awayFinalThird += c.awayAttacks;

    if (c.homeIntensity > peakHomeCell.homeIntensity) peakHomeCell = c;
    if (c.awayIntensity > peakAwayCell.awayIntensity) peakAwayCell = c;
  }

  const hTotalRow = Math.max(1, homeRowSums[0] + homeRowSums[1] + homeRowSums[2]);
  const homeLeftPct = Math.round((homeRowSums[0] / hTotalRow) * 100);
  const homeCenterPct = Math.round((homeRowSums[1] / hTotalRow) * 100);
  const homeRightPct = Math.max(0, 100 - homeLeftPct - homeCenterPct);

  // For Away attacking right -> left: row 2 is Away's left flank, row 0 is Away's right flank
  const aTotalRow = Math.max(1, awayRowSums[0] + awayRowSums[1] + awayRowSums[2]);
  const awayLeftPct = Math.round((awayRowSums[2] / aTotalRow) * 100);
  const awayCenterPct = Math.round((awayRowSums[1] / aTotalRow) * 100);
  const awayRightPct = Math.max(0, 100 - awayLeftPct - awayCenterPct);

  return {
    homeSamples,
    awaySamples,
    cells,
    homeSummary: {
      teamName: match.homeTeam,
      leftFlankPct: homeLeftPct,
      centerPct: homeCenterPct,
      rightFlankPct: homeRightPct,
      totalAttacks: homeDangerousBase,
      finalThirdEntries: Math.max(6, homeFinalThird),
      peakZoneLabel: `${peakHomeCell.zoneLabel} · ${peakHomeCell.corridorLabel}`,
      peakIntensity: peakHomeCell.homeIntensity,
    },
    awaySummary: {
      teamName: match.awayTeam,
      leftFlankPct: awayLeftPct,
      centerPct: awayCenterPct,
      rightFlankPct: awayRightPct,
      totalAttacks: awayDangerousBase,
      finalThirdEntries: Math.max(5, awayFinalThird),
      peakZoneLabel: `${peakAwayCell.zoneLabel} · ${peakAwayCell.corridorLabel}`,
      peakIntensity: peakAwayCell.awayIntensity,
    },
    maxCellIntensity,
  };
}
