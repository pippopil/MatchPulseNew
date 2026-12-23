import { MatchAnalysis } from '../types/football';

export interface RollingStatSnapshot {
  timestamp: number;
  minute: number;
  shots: number;
  shotsOnTarget: number;
  corners: number;
  dangerousAttacks: number;
  xg: number;
  isReal: boolean;
}

export interface RollingWindowDelta {
  hasHistory: boolean;
  windowMinutes: number;
  deltaShots: number;
  deltaShotsOnTarget: number;
  deltaCorners: number;
  deltaDangerousAttacks: number;
  deltaXg: number;
  recentXgRatePer15: number;
  recentSotRatePer15: number;
  isStalled: boolean;
  isAccelerating: boolean;
  summary: string;
}

const STORAGE_KEY = 'matchpulse_rolling_snapshots_v1';
const MAX_AGE_MS = 25 * 60 * 1000;
const MAX_SNAPSHOTS_PER_MATCH = 20;

let snapshotCache: Record<string, RollingStatSnapshot[]> | null = null;

function loadSnapshots(): Record<string, RollingStatSnapshot[]> {
  if (snapshotCache) return snapshotCache;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    snapshotCache = raw ? JSON.parse(raw) : {};
  } catch {
    snapshotCache = {};
  }
  return snapshotCache!;
}

function saveSnapshots(data: Record<string, RollingStatSnapshot[]>): void {
  snapshotCache = data;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore quota errors
  }
}

/**
 * Records a live statistics snapshot for a match and trims stale history (>25 min).
 */
export function recordLiveStatsSnapshot(
  match: MatchAnalysis,
  effective: {
    shots: number;
    shotsOnTarget: number;
    corners: number;
    dangerousAttacks: number;
    xg: number;
    isReal: boolean;
  }
): void {
  if (match.status !== 'live') return;
  const minute = match.liveMinute ?? 0;
  if (minute <= 0) return;

  const store = loadSnapshots();
  const now = Date.now();
  const list = (store[match.id] || []).filter((s) => now - s.timestamp <= MAX_AGE_MS);

  const last = list[list.length - 1];
  // Only append if enough time or a game minute has passed, or values changed
  if (
    last &&
    last.minute === minute &&
    last.shots === effective.shots &&
    last.shotsOnTarget === effective.shotsOnTarget &&
    last.corners === effective.corners &&
    Math.abs(last.xg - effective.xg) < 0.05
  ) {
    return;
  }

  list.push({
    timestamp: now,
    minute,
    shots: effective.shots,
    shotsOnTarget: effective.shotsOnTarget,
    corners: effective.corners,
    dangerousAttacks: effective.dangerousAttacks,
    xg: Number(effective.xg.toFixed(2)),
    isReal: effective.isReal,
  });

  store[match.id] = list.slice(-MAX_SNAPSHOTS_PER_MATCH);
  saveSnapshots(store);
}

/**
 * Computes activity acceleration over the last ~10–15 minutes for a live match.
 * Detects both surging pressure and "dead" matches (stalled with zero new shots).
 */
export function getRollingWindowDelta(
  matchId: string,
  currentMinute: number,
  current: {
    shots: number;
    shotsOnTarget: number;
    corners: number;
    dangerousAttacks: number;
    xg: number;
    isReal: boolean;
  }
): RollingWindowDelta {
  const store = loadSnapshots();
  const list = store[matchId] || [];
  if (list.length < 2) {
    return {
      hasHistory: false,
      windowMinutes: 0,
      deltaShots: 0,
      deltaShotsOnTarget: 0,
      deltaCorners: 0,
      deltaDangerousAttacks: 0,
      deltaXg: 0,
      recentXgRatePer15: 0,
      recentSotRatePer15: 0,
      isStalled: false,
      isAccelerating: false,
      summary: 'Сбор окна 10–15 мин…',
    };
  }

  // Pick snapshot roughly 10–15 game minutes ago (or earliest available >= 4 min ago)
  const targetMinute = currentMinute - 12;
  let baseline = list[0];
  let bestDist = Infinity;
  for (const snap of list) {
    const gap = currentMinute - snap.minute;
    if (gap < 4) continue;
    const dist = Math.abs(snap.minute - targetMinute);
    if (dist < bestDist) {
      bestDist = dist;
      baseline = snap;
    }
  }

  const windowMinutes = Math.max(0, currentMinute - baseline.minute);
  if (windowMinutes < 4) {
    return {
      hasHistory: false,
      windowMinutes,
      deltaShots: 0,
      deltaShotsOnTarget: 0,
      deltaCorners: 0,
      deltaDangerousAttacks: 0,
      deltaXg: 0,
      recentXgRatePer15: 0,
      recentSotRatePer15: 0,
      isStalled: false,
      isAccelerating: false,
      summary: `Окно ${windowMinutes}′ (мало данных)`,
    };
  }

  const deltaShots = Math.max(0, current.shots - baseline.shots);
  const deltaShotsOnTarget = Math.max(0, current.shotsOnTarget - baseline.shotsOnTarget);
  const deltaCorners = Math.max(0, current.corners - baseline.corners);
  const deltaDangerousAttacks = Math.max(0, current.dangerousAttacks - baseline.dangerousAttacks);
  const deltaXg = Number(Math.max(0, current.xg - baseline.xg).toFixed(2));
  const recentXgRatePer15 = Number(((deltaXg / windowMinutes) * 15).toFixed(2));
  const recentSotRatePer15 = Number(((deltaShotsOnTarget / windowMinutes) * 15).toFixed(2));

  // A match is considered "stalled" if 10+ minutes elapsed with zero new shots and <= 1 corner,
  // OR 12+ minutes with zero shots on target, minimal xG (<0.08), and <= 1 corner
  // (prevents a single random long-range miss from hiding a "dead" game).
  const isStalled =
    (windowMinutes >= 10 && deltaShots === 0 && deltaShotsOnTarget === 0 && deltaCorners <= 1) ||
    (windowMinutes >= 12 && deltaShotsOnTarget === 0 && deltaCorners <= 1 && deltaXg < 0.08);

  // Accelerating pressure in the recent window (strictly requires real momentum)
  const isAccelerating =
    deltaShotsOnTarget >= 2 ||
    deltaXg >= 0.25 ||
    (deltaShots >= 3 && deltaCorners >= 2) ||
    deltaDangerousAttacks >= 10;

  const parts: string[] = [];
  parts.push(`за ${windowMinutes}′:`);
  if (deltaShots > 0 || deltaShotsOnTarget > 0) {
    parts.push(`${deltaShots} уд. (${deltaShotsOnTarget} в створ)`);
  } else {
    parts.push('0 уд.');
  }
  if (deltaCorners > 0) parts.push(`угл. +${deltaCorners}`);
  if (deltaXg >= 0.08) parts.push(`+${deltaXg.toFixed(2)} xG`);

  return {
    hasHistory: true,
    windowMinutes,
    deltaShots,
    deltaShotsOnTarget,
    deltaCorners,
    deltaDangerousAttacks,
    deltaXg,
    recentXgRatePer15,
    recentSotRatePer15,
    isStalled,
    isAccelerating,
    summary: parts.join(' '),
  };
}
