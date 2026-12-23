export type MatchStatus = 'live' | 'upcoming' | 'finished';
export type DataSourceType = 'flashscore' | 'betboom' | 'fonbet' | 'sofascore' | 'livescore' | 'espn';

export interface GoalInterval {
  id: '1-15' | '16-30' | '31-45' | '46-60' | '61-75' | '76-90';
  label: string; // "1-15'", "16-30'", "31-45+'", "46-60'", "61-75'", "76-90+'"
  half: 1 | 2;
  // Home team stats
  homeGoalsScored: number;
  homeGoalsConceded: number;
  homeScoredPercent: number; // e.g. 18.5%
  homeConcededPercent: number;
  // Away team stats
  awayGoalsScored: number;
  awayGoalsConceded: number;
  awayScoredPercent: number;
  awayConcededPercent: number;
  // Combined / H2H
  totalH2HGoals: number;
  isPeakDanger?: boolean;
}

export interface H2HMatch {
  id: string;
  date: string;
  tournament: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  halfTimeScore?: string;
  totalGoals: number;
}

export interface H2HSummary {
  totalMatches: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeGoalsScored: number;
  awayGoalsScored: number;
  avgTotalGoals: number;
  bttsPercent: number; // Обе забьют %
  over25Percent: number; // Тотал больше 2.5 %
  matches: H2HMatch[];
  isReal?: boolean;
}

export interface TeamRecentMatch {
  id: string;
  date: string;
  tournament: string;
  opponent: string;
  isHome: boolean;
  score: string;
  goalsScored: number;
  goalsConceded: number;
  result: 'W' | 'D' | 'L';
  totalGoals: number;
}

export interface TeamFormStats {
  teamName: string;
  form: ('W' | 'D' | 'L')[];
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsScoredTotal: number;
  goalsConcededTotal: number;
  avgGoalsScored: number;
  avgGoalsConceded: number;
  cleanSheets: number;
  failedToScore: number;
  homeStats: {
    matches: number;
    scored: number;
    conceded: number;
    avgScored: number;
    avgConceded: number;
  };
  awayStats: {
    matches: number;
    scored: number;
    conceded: number;
    avgScored: number;
    avgConceded: number;
  };
  matches: TeamRecentMatch[];
  isReal?: boolean;
}

export interface MatchLiveEvent {
  id: string;
  minute: number;
  type: 'goal' | 'yellow_card' | 'red_card' | 'penalty';
  team: 'home' | 'away';
  player: string;
  description?: string;
}

export type GoalIntervalId = '1-15' | '16-30' | '31-45' | '46-60' | '61-75' | '76-90';

export type GoalTimingArchetype =
  | 'fast_favorite_storm'
  | 'early_open_exchange'
  | 'pre_break_pressure'
  | 'post_break_surge'
  | 'mid_second_breakthrough'
  | 'late_drama';

export interface EarlyGoalFactor {
  id: string;
  label: string;
  detail: string;
  met: boolean;
  weight: number;
}

export interface EarlyGoalAnalysis {
  isFastGoalCandidate: boolean;
  strength: 'very_high' | 'high' | 'medium' | 'low';
  score: number; // 0..100 composite fast-goal index
  earlyGoalProb15: number; // % chance of goal in 1-15'
  earlyGoalProb30: number; // % chance of goal in 1-30'
  secondHalfStartProb: number; // % chance of goal in 46-60'
  archetype: GoalTimingArchetype;
  archetypeLabel: string;
  peakIntervalId: GoalIntervalId;
  peakIntervalLabel: string;
  isPeakEarly: boolean; // true if peak is 1-15', 16-30', or 46-60'
  factors: EarlyGoalFactor[];
  summary: string;
  methodologyNote: string;
  confidence?: 'high' | 'medium' | 'low';
  leagueProfileLabel?: string;
}

export interface LiveMatchStats {
  isReal: boolean;
  source: string;
  updatedAt: number;
  homeShots?: number;
  awayShots?: number;
  homeShotsOnTarget?: number;
  awayShotsOnTarget?: number;
  homeDangerousAttacks?: number;
  awayDangerousAttacks?: number;
  homeCorners?: number;
  awayCorners?: number;
  homePossession?: number;
  awayPossession?: number;
  homeRedCards?: number;
  awayRedCards?: number;
  homeYellowCards?: number;
  awayYellowCards?: number;
  homeXg?: number;
  awayXg?: number;
}

export interface OddsMovement {
  openingOver25?: number;
  currentOver25?: number;
  over25DropPercent?: number;
  direction?: 'dropping' | 'rising' | 'stable';
}

export type TrackedSignalType =
  | 'live_brewing'
  | 'first_half_0_0'
  | 'second_half_over05'
  | 'team_itb'
  | 'dry_under';
export type SignalOutcomeStatus = 'pending' | 'hit' | 'miss' | 'expired';

export interface SignalRecord {
  id: string;
  matchId: string;
  tournament: string;
  homeTeam: string;
  awayTeam: string;
  signalType: TrackedSignalType;
  targetSide?: 'home' | 'away';
  targetTeam?: string;
  triggeredAt: number;
  minuteAtSignal: number;
  scoreHomeAtSignal: number;
  scoreAwayAtSignal: number;
  probabilityAtSignal: number;
  brewingScore: number;
  confluenceCount: number;
  hasRealStats: boolean;
  strictModePassed: boolean;
  over25Odd?: number;
  estimatedOdd?: number;
  roiResult?: number;
  status: SignalOutcomeStatus;
  resolvedAt?: number;
  resolvedMinute?: number;
  resolvedScoreHome?: number;
  resolvedScoreAway?: number;
  resolutionNote?: string;
}

export interface SignalBucketStat {
  label: string;
  total: number;
  hits: number;
  misses: number;
  hitRate: number;
  avgOdd?: number;
  roiPercent?: number;
  profitUnits?: number;
}

export interface SignalBacktestStats {
  totalRecorded: number;
  pending: number;
  resolved: number;
  hits: number;
  misses: number;
  expired: number;
  hitRate: number;
  avgOdd: number;
  roiPercent: number;
  profitUnits: number;
  liveBrewing: SignalBucketStat;
  firstHalf00: SignalBucketStat;
  secondHalfOver05: SignalBucketStat;
  teamItb: SignalBucketStat;
  dryUnder: SignalBucketStat;
  strictOnly: SignalBucketStat;
  realStatsOnly: SignalBucketStat;
  estimatedOnly: SignalBucketStat;
  byTournament: SignalBucketStat[];
  byMinuteRange: SignalBucketStat[];
  blacklistedLeagues: string[];
  whitelistedLeagues: string[];
  calibrationAdvice: string;
}

export interface MatchAnalysis {
  id: string;
  source: 'LiveScore' | 'Fonbet & Flashscore' | 'ESPN World' | string;
  sourceType?: DataSourceType;
  tournament: string;
  country: string;
  homeTeam: string;
  awayTeam: string;
  startTime: string; // ISO string
  displayTime: string; // "19:30" or "Сегодня, 21:45"
  status: MatchStatus;
  liveMinute?: number;
  livePeriod?: string; // "1-й тайм", "Перерыв", "2-й тайм", "90+3'"
  homeScore?: number;
  awayScore?: number;
  halfTimeScore?: string;
  
  // 15-minute interval distribution
  intervals15: {
    intervals: GoalInterval[];
    firstHalfHomePercent: number;
    firstHalfAwayPercent: number;
    secondHalfHomePercent: number;
    secondHalfAwayPercent: number;
    lateGoalRiskPercent: number; // 76-90+
  };

  // Pre-match stats
  h2h: H2HSummary;
  homeTeamStats: TeamFormStats;
  awayTeamStats: TeamFormStats;

  // Key metrics and indicators
  metrics: {
    predTotalOver25: number; // %
    predTotalOver15: number; // %
    predBTTS: number; // % Обе забьют
    firstHalfGoalProb: number; // %
    secondHalfGoalProb: number; // %
    highestScoringInterval: string;
    dangerLevel: 'high' | 'medium' | 'low';
    forecastNote: string;
    earlyGoalAnalysis?: EarlyGoalAnalysis;
  };

  liveEvents?: MatchLiveEvent[];
  liveStats?: LiveMatchStats;
  oddsMovement?: OddsMovement;
  pressureData?: PitchMomentumStats;
  lineups?: MatchLineups;
  outcomeProbabilities?: OutcomeProbabilities;
  odds?: {
    homeWin: number;
    draw: number;
    awayWin: number;
    totalOver25: number;
    totalUnder25: number;
  };
  bookmakerOdds?: BookmakerOddsQuote[];
  isRealForm?: boolean;
  isRealH2H?: boolean;
  isRealOdds?: boolean;
  isRealEvents?: boolean;
  statsSource?: string;
  statsLoading?: boolean;
  externalIds?: {
    flashscoreId?: string;
    espnEventId?: string;
    espnHomeTeamId?: string;
    espnAwayTeamId?: string;
    livescoreId?: string;
  };
}

export interface BookmakerOddsQuote {
  bookmaker: string;
  homeWin: number;
  draw: number;
  awayWin: number;
  totalOver25: number;
  totalUnder25: number;
  updatedMinutesAgo?: number;
}

export interface OutcomeProbabilities {
  homeWin: number; // П1 % (0-100)
  draw: number;    // X % (0-100)
  awayWin: number; // П2 % (0-100)
  dominantOutcome: 'home' | 'draw' | 'away';
  confidence: 'high' | 'medium' | 'moderate';
  rationale: string;
}

export interface PlayerLineup {
  number: number;
  name: string;
  position: 'GK' | 'DF' | 'MF' | 'FW';
  isCaptain?: boolean;
  gridPos?: { x: number; y: number }; // 0-100 coordinates on tactical pitch
  rating?: number;
}

export interface TeamLineupInfo {
  teamName: string;
  formation: string; // e.g., '4-3-3', '4-2-3-1', '3-5-2', '4-4-2'
  coach: string;
  starters: PlayerLineup[];
  substitutes: PlayerLineup[];
}

export interface MatchLineups {
  home: TeamLineupInfo;
  away: TeamLineupInfo;
}

export type StreakType = 'win' | 'unbeaten' | 'draw' | 'loss' | 'winless' | 'scoring' | 'conceding' | 'clean_sheet' | 'over25';

export interface TeamStreakBadge {
  id: string;
  type: StreakType;
  count: number;
  label: string; // e.g., "3 победы подряд"
  description: string;
  variant: 'positive' | 'warning' | 'negative' | 'neutral';
}

export interface PressureZonePoint {
  id: string;
  name: string;
  x: number; // 0-100 (left to right, home attacking towards 100, away towards 0)
  y: number; // 0-100 (top to bottom of pitch)
  intensity: number; // 0-100
  team: 'home' | 'away' | 'both';
  actionType: 'dangerous_attack' | 'box_entry' | 'shot' | 'possession' | 'high_press';
  description: string;
}

export interface PitchMomentumStats {
  homePossession: number; // %
  awayPossession: number; // %
  homeDangerousAttacks: number;
  awayDangerousAttacks: number;
  homeBoxEntries: number;
  awayBoxEntries: number;
  homePressureIndex: number; // 0-100
  awayPressureIndex: number; // 0-100
  dominantTeam: 'home' | 'away' | 'balanced';
  activeHotspot: string;
  points: PressureZonePoint[];
}

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  enabled: boolean;
  minGoalProbability: number; // e.g. 70
  notifyOnGoals: boolean;
  notifyOnLatePressure: boolean; // 76-90+ min
  notifyOnOver25: boolean;
  notifyOnH2HDominance: boolean; // H2H win-rate anomaly push
  minH2HWinRatePercent: number; // e.g. 70%
  minH2HMatches: number; // e.g. 3
}

export interface H2HDominanceAnalysis {
  totalMatches: number;
  dominantSide: 'home' | 'away';
  dominantTeam: string;
  opponentTeam: string;
  dominantWins: number;
  opponentWins: number;
  draws: number;
  homeWinRate: number;
  awayWinRate: number;
  winRatePercent: number;
  dominantGoals: number;
  opponentGoals: number;
  goalDiff: number;
  thresholdPercent: number;
  minMatchesRequired: number;
  isAnomaly: boolean;
  severity: 'none' | 'high' | 'extreme';
  summary: string;
}

export interface FilterState {
  sourceType: DataSourceType;
  status: 'all' | 'live' | 'upcoming' | 'finished';
  liveSignalFilter:
    | 'all'
    | 'brewing'
    | 'first_half_0_0'
    | 'second_half_over05'
    | 'team_itb'
    | 'dry_under'
    | 'any_signal';
  timeRange: 'all' | '1h' | '3h' | '6h' | 'today';
  liveMinuteMin: number;
  liveMinuteMax: number;
  minOver25Percent: number; // 0 to 100
  minFirstHalfGoalPercent: number; // 0 to 100
  minLateGoalPercent: number; // 0 to 100
  minBttsPercent: number; // 0 to 100
  searchQuery: string;
  tournament: string;
}
