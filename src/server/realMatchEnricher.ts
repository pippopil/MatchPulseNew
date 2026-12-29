import {
  MatchAnalysis,
  TeamFormStats,
  TeamRecentMatch,
  H2HSummary,
  H2HMatch,
  LiveMatchStats,
  MatchLiveEvent
} from '../types/football';
import { isNativeCapacitor, nativeHttpGet } from '../utils/platform';
import { buildContextAwareIntervals } from '../services/goalTimingService';
import { BoundedTtlCache, runResilientFetch } from './fetchResilience';

// Universal fetch: native CapacitorHttp on Android/iOS, direct fetch on Node.js with dedup & per-host rate limiting
async function enricherFetchText(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs: number = 4500
): Promise<string | null> {
  if (isNativeCapacitor()) {
    return runResilientFetch(
      url,
      async () => {
        const res = await nativeHttpGet(url, headers, timeoutMs);
        if (res && res.ok) {
          try {
            return await res.text();
          } catch {
            return null;
          }
        }
        return null;
      },
      { maxConcurrentPerHost: 4, minSpacingMs: 30 }
    );
  }

  if (typeof window !== 'undefined') {
    // Browser cannot send custom x-fsign/CORS directly; rely on server /api/match-details
    return null;
  }

  return runResilientFetch(
    url,
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method: 'GET',
          headers,
          signal: controller.signal
        });
        if (!res.ok) return null;
        return await res.text();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
    { maxConcurrentPerHost: 6, minSpacingMs: 25 }
  );
}

async function enricherFetchJson(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs: number = 4500
): Promise<any | null> {
  const txt = await enricherFetchText(url, headers, timeoutMs);
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

// =========================================================================
// 1. Cyrillic -> Latin transliteration & cross-source fuzzy team matching
// =========================================================================

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya'
};

// High-value football club & city aliases (normalized Russian/translit -> canonical English tokens)
const TEAM_ALIAS_MAP: Array<[RegExp, string]> = [
  [/аль[\s-]?ахли|al[\s-]?ahli/g, 'al ahli'],
  [/аль[\s-]?наср|al[\s-]?nas+r/g, 'al nassr'],
  [/аль[\s-]?хил[яа]л[ь]?|al[\s-]?hilal/g, 'al hilal'],
  [/аль[\s-]?ит+ихад|al[\s-]?it+ihad/g, 'al ittihad'],
  [/аль[\s-]?шабаб|al[\s-]?shabab/g, 'al shabab'],
  [/аль[\s-]?итифак|аль[\s-]?эттифак|al[\s-]?et+ifaq/g, 'al ettifaq'],
  [/аль[\s-]?таав[уо]н|al[\s-]?ta+wou?n/g, 'al taawon'],
  [/аль[\s-]?фейс[ао]л[иы]|al[\s-]?faysaly|al[\s-]?faisaly/g, 'al faysaly'],
  [/аль[\s-]?кадис[ия]+|al[\s-]?qad[is]iah|al[\s-]?qadsiyah/g, 'al qadsiah'],
  [/аль[\s-]?файха|al[\s-]?fayha/g, 'al fayha'],
  [/аль[\s-]?фатех|al[\s-]?fateh/g, 'al fateh'],
  [/аль[\s-]?холуд|аль[\s-]?хулуд|al[\s-]?kholood/g, 'al kholood'],
  [/аль[\s-]?хазем|аль[\s-]?хазм|al[\s-]?hazem/g, 'al hazem'],
  [/аль[\s-]?гарафа|al[\s-]?gharafa/g, 'al gharafa'],
  [/аль[\s-]?садд|al[\s-]?sadd/g, 'al sadd'],
  [/аль[\s-]?айн|al[\s-]?ain/g, 'al ain'],
  [/аль[\s-]?васл|al[\s-]?wasl/g, 'al wasl'],
  [/аль[\s-]?духаил[ь]?|al[\s-]?duhail/g, 'al duhail'],
  [/аль[\s-]?рияд|эр[\s-]?рияд|al[\s-]?riyadh|riyad/g, 'riyadh'],
  [/джидда|jiddah?|jeddah/g, ''],
  [/дубай|dubai/g, 'dubai'],
  [/бавария/g, 'bayern'],
  [/боруссия/g, 'borussia'],
  [/дортмунд/g, 'dortmund'],
  [/менхенгладбах/g, 'monchengladbach'],
  [/байер\b/g, 'leverkusen'],
  [/лейпциг/g, 'leipzig'],
  [/айнтрахт/g, 'eintracht'],
  [/вольфсбург/g, 'wolfsburg'],
  [/штутгарт/g, 'stuttgart'],
  [/франкфурт/g, 'frankfurt'],
  [/реал\s+мадрид/g, 'real madrid'],
  [/атлетико/g, 'atletico'],
  [/атлетик/g, 'athletic'],
  [/барселона/g, 'barcelona'],
  [/севилья/g, 'sevilla'],
  [/валенсия/g, 'valencia'],
  [/вильярреал/g, 'villarreal'],
  [/бетис/g, 'betis'],
  [/сосьедад/g, 'sociedad'],
  [/жирона/g, 'girona'],
  [/манчестер\s+сити/g, 'manchester city'],
  [/манчестер\s+юнайтед/g, 'manchester united'],
  [/ливерпуль/g, 'liverpool'],
  [/арсенал/g, 'arsenal'],
  [/челси/g, 'chelsea'],
  [/тоттенхэм|тоттенхем/g, 'tottenham'],
  [/ньюкасл/g, 'newcastle'],
  [/астон\s+вилла/g, 'aston villa'],
  [/брайтон/g, 'brighton'],
  [/вест\s+хэм/g, 'west ham'],
  [/эвертон/g, 'everton'],
  [/вулверхэмптон/g, 'wolves'],
  [/ювентус/g, 'juventus'],
  [/интернационале|интер\b/g, 'inter'],
  [/милан/g, 'milan'],
  [/наполи/g, 'napoli'],
  [/рома\b/g, 'roma'],
  [/лацио/g, 'lazio'],
  [/аталанта/g, 'atalanta'],
  [/фиорентина/g, 'fiorentina'],
  [/болонья/g, 'bologna'],
  [/пари\s+сен[\s-]?жермен|paris\s+saint[\s-]?germain|paris\s+sg|псж/g, 'psg'],
  [/бавар[ия]+|bayern\s+munich|bayern\s+munchen/g, 'bayern'],
  [/марсель/g, 'marseille'],
  [/лион\b/g, 'lyon'],
  [/монако/g, 'monaco'],
  [/лилль/g, 'lille'],
  [/ницца/g, 'nice'],
  [/порту/g, 'porto'],
  [/бенфика/g, 'benfica'],
  [/спортинг/g, 'sporting'],
  [/аякс/g, 'ajax'],
  [/фейеноорд/g, 'feyenoord'],
  [/псв\b/g, 'psv'],
  [/галатасарай/g, 'galatasaray'],
  [/фенербахче/g, 'fenerbahce'],
  [/бешикташ/g, 'besiktas'],
  [/трабзонспор/g, 'trabzonspor'],
  [/зенит/g, 'zenit'],
  [/спартак/g, 'spartak'],
  [/цска/g, 'cska'],
  [/локомотив/g, 'lokomotiv'],
  [/динамо/g, 'dynamo'],
  [/краснодар/g, 'krasnodar'],
  [/ростов/g, 'rostov'],
  [/рубин/g, 'rubin'],
  [/крылья\s+советов/g, 'krylya sovetov'],
  [/ахмат/g, 'akhmat'],
  [/факел/g, 'fakel'],
  [/оренбург/g, 'orenburg'],
  [/пари\s+нн/g, 'pari nn'],
  [/балтика/g, 'baltika'],
  [/шахт[её]р/g, 'shakhtar'],
  [/олимпиакос/g, 'olympiacos'],
  [/панатинаикос/g, 'panathinaikos'],
  [/паок/g, 'paok'],
  [/селтик/g, 'celtic'],
  [/рейнджерс/g, 'rangers'],
  [/брюгге/g, 'club brugge'],
  [/андерлехт/g, 'anderlecht'],
  [/зальцбург/g, 'salzburg'],
  [/штурм/g, 'sturm'],
  [/славия/g, 'slavia'],
  [/спарта/g, 'sparta'],
  [/звезда/g, 'zvezda'],
  [/партизан/g, 'partizan'],
  [/фламенго/g, 'flamengo'],
  [/палмейрас/g, 'palmeiras'],
  [/бока\s+хуниорс/g, 'boca juniors'],
  [/ривер\s+плейт/g, 'river plate'],
  [/юнайтед/g, 'united'],
  [/сити\b/g, 'city'],
  [/таун/g, 'town'],
  [/роверс/g, 'rovers'],
  [/уондерерс/g, 'wanderers'],
  [/атлетик/g, 'athletic']
];

const NOISE_TOKENS = new Set([
  'fc', 'fk', 'sc', 'cf', 'afc', 'ac', 'as', 'ss', 'ssc', 'sv', 'vfb', 'vfl',
  'tsv', 'sk', 'bk', 'if', 'ik', 'jk', 'nk', 'gnk', 'hnk', 'pfk', 'sfc', 'cd',
  'ud', 'rc', 'rcd', 'sd', 'ca', 'cs', 'cr', 'ec', 'se', 'club', 'clube', 'fk',
  'saudi', 'ksa', 'fc', 'de', 'da', 'do', 'la', 'le', 'el', 'the', 'er',
  'riyadh', 'riyad', 'jeddah', 'jidda', 'jiddah', 'doha', 'abu', 'dhabi',
  'sporting', 'calcio', 'futbol', 'football', 'soccer', 'jk', 'sp', 'rj', 'mg', 'rs'
]);

function extractTeamCategoryTags(raw: string): { isYouth: boolean; isWomen: boolean; isReserve: boolean } {
  const s = raw.toLowerCase();
  const isYouth = /\b(u[\s-]?(?:15|16|17|18|19|20|21|22|23)|юниор|молод[её]ж|youth|junior)\b/.test(s);
  const isWomen = /\b(\(w\)|\(ж\)|жен\.?|women|woman|ladies|fem\.?|femenino|frauen)\b/.test(s);
  const isReserve = /\b(ii|b|reserves?|резерв|мол\.?|2)\b/.test(s) && !/\b(19|21|23)\b/.test(s);
  return { isYouth, isWomen, isReserve };
}

export function normalizeTeamName(raw: string): string {
  if (!raw) return '';
  let s = raw.toLowerCase().trim();
  // Remove bracketed suffixes like (Ж), (W), (Сауд), (U21) after category check
  s = s.replace(/\([^)]*\)/g, ' ');
  // Apply aliases before translit
  for (const [re, replacement] of TEAM_ALIAS_MAP) {
    s = s.replace(re, ` ${replacement} `);
  }
  // Transliterate any remaining Cyrillic
  let out = '';
  for (const ch of s) {
    out += CYRILLIC_TO_LATIN[ch] !== undefined ? CYRILLIC_TO_LATIN[ch] : ch;
  }
  // Normalize diacritics and punctuation
  out = out
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Apply aliases once more on pure Latin
  for (const [re, replacement] of TEAM_ALIAS_MAP) {
    out = out.replace(re, ` ${replacement} `);
  }
  return out.replace(/\s+/g, ' ').trim();
}

function getCoreTokens(raw: string): string[] {
  const norm = normalizeTeamName(raw);
  const parts = norm.split(' ').filter(Boolean);
  const filtered = parts.filter((p) => p.length > 1 && !NOISE_TOKENS.has(p));
  return filtered.length > 0 ? filtered : parts;
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4) {
    if (a.startsWith(b) || b.startsWith(a)) return 0.9;
    // Strip doubled consonants (ittihad/itihad, nassr/nasr, etti/eti)
    const sa = a.replace(/(.)\1+/g, '$1');
    const sb = b.replace(/(.)\1+/g, '$1');
    if (sa === sb) return 0.95;
    if (sa.startsWith(sb) || sb.startsWith(sa)) return 0.85;
  }
  // Simple Dice bigram similarity for minor translit differences
  if (a.length < 3 || b.length < 3) return 0;
  const bigrams = (s: string) => {
    const res = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      res.set(bg, (res.get(bg) || 0) + 1);
    }
    return res;
  };
  const ba = bigrams(a);
  const bb = bigrams(b);
  let overlap = 0;
  for (const [bg, countA] of ba.entries()) {
    const countB = bb.get(bg);
    if (countB) overlap += Math.min(countA, countB);
  }
  const total = a.length - 1 + (b.length - 1);
  return total > 0 ? (2 * overlap) / total : 0;
}

export function teamMatchScore(teamA: string, teamB: string): number {
  const catA = extractTeamCategoryTags(teamA);
  const catB = extractTeamCategoryTags(teamB);
  if (catA.isWomen !== catB.isWomen) return 0;
  if (catA.isYouth !== catB.isYouth) return 0;
  if (catA.isReserve !== catB.isReserve) return 0;

  const ta = getCoreTokens(teamA);
  const tb = getCoreTokens(teamB);
  if (ta.length === 0 || tb.length === 0) return 0;

  const sa = ta.join(' ');
  const sb = tb.join(' ');
  if (sa === sb) return 1.0;

  // Compact alphanumeric equality (e.g. "al ahli" vs "alahli")
  const ca = sa.replace(/\s+/g, '');
  const cb = sb.replace(/\s+/g, '');
  if (ca === cb) return 0.98;

  // Weighted best-match average across tokens
  let sumA = 0;
  for (const a of ta) {
    let best = 0;
    for (const b of tb) {
      const sc = tokenSimilarity(a, b);
      if (sc > best) best = sc;
    }
    sumA += best;
  }
  let sumB = 0;
  for (const b of tb) {
    let best = 0;
    for (const a of ta) {
      const sc = tokenSimilarity(a, b);
      if (sc > best) best = sc;
    }
    sumB += best;
  }

  const avgA = sumA / ta.length;
  const avgB = sumB / tb.length;

  // Prefer distinguishing second token (e.g. "al ahli" vs "al nassr" MUST NOT match on "al"!)
  const nonPrefixA = ta.filter((t) => t !== 'al' && t !== 'el' && t !== 'fc' && t !== 'real' && t !== 'saint' && t !== 'san' && t !== 'st');
  const nonPrefixB = tb.filter((t) => t !== 'al' && t !== 'el' && t !== 'fc' && t !== 'real' && t !== 'saint' && t !== 'san' && t !== 'st');
  if (nonPrefixA.length > 0 && nonPrefixB.length > 0) {
    let bestDistinct = 0;
    for (const a of nonPrefixA) {
      for (const b of nonPrefixB) {
        const sc = tokenSimilarity(a, b);
        if (sc > bestDistinct) bestDistinct = sc;
      }
    }
    if (bestDistinct < 0.72) return 0;
  }

  return Math.min(avgA, avgB) * 0.6 + Math.max(avgA, avgB) * 0.4;
}

// =========================================================================
// 2. Flashscore Schedule Index & Detail Feed Parsers (REAL DATA)
// =========================================================================

const FLASHSCORE_HEADERS = {
  'x-fsign': 'SW9D1eZo',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
};

interface FlashscoreIndexEntry {
  id: string;
  home: string;
  away: string;
  startTs: number;
  ab: string; // '1' upcoming, '2' live, '3' finished
  homeScore?: number;
  awayScore?: number;
  halfTimeScore?: string;
}

interface FlashscoreEventsBundle {
  events: MatchLiveEvent[];
  halfTimeScore?: string;
  currentScore?: { home: number; away: number };
}

let fsIndexCache: { time: number; entries: FlashscoreIndexEntry[] } | null = null;
const FS_INDEX_TTL_MS = 60 * 1000;

const H2H_FORM_TTL_MS = 30 * 60 * 1000; // 30 minutes
const h2hFormCache = new BoundedTtlCache<RealFormAndH2H | null>(H2H_FORM_TTL_MS, 400);

const FS_LIVE_STATS_TTL_MS = 25 * 1000; // 25 seconds
const fsLiveStatsCache = new BoundedTtlCache<LiveMatchStats | null>(FS_LIVE_STATS_TTL_MS, 300);

const FS_EVENTS_TTL_MS = 25 * 1000;
const fsEventsCache = new BoundedTtlCache<FlashscoreEventsBundle | null>(FS_EVENTS_TTL_MS, 300);

function readFsField(chunk: string, key: string): string {
  const idx = chunk.indexOf(`${key}÷`);
  if (idx === -1) return '';
  if (idx > 0 && chunk[idx - 1] !== '¬' && chunk[idx - 1] !== '~') {
    const m = chunk.match(new RegExp(`(?:^|¬|~)${key}÷([^¬]*)`));
    return m ? m[1] : '';
  }
  const start = idx + key.length + 1;
  const end = chunk.indexOf('¬', start);
  return end === -1 ? chunk.slice(start) : chunk.slice(start, end);
}

function parseHalfTimeTuple(ht?: string): [number, number] | null {
  if (!ht) return null;
  const m = ht.match(/^(\d+)\s*:\s*(\d+)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

export function reconcileScoreAndHalfTime(
  match: MatchAnalysis,
  evCurrentScore?: { home: number; away: number },
  fsEntry?: FlashscoreIndexEntry | null
): void {
  const isFlashscore = match.sourceType === 'flashscore';
  const curH = match.homeScore;
  const curA = match.awayScore;
  const curSum = (curH ?? 0) + (curA ?? 0);

  if (evCurrentScore && (match.status === 'live' || match.status === 'finished')) {
    const evSum = evCurrentScore.home + evCurrentScore.away;
    if (curH === undefined || curA === undefined || isFlashscore || evSum >= curSum) {
      match.homeScore = evCurrentScore.home;
      match.awayScore = evCurrentScore.away;
    }
  } else if (
    fsEntry &&
    fsEntry.homeScore !== undefined &&
    fsEntry.awayScore !== undefined &&
    (match.status === 'live' || match.status === 'finished')
  ) {
    const fsSum = fsEntry.homeScore + fsEntry.awayScore;
    if (curH === undefined || curA === undefined || (isFlashscore && fsSum > curSum)) {
      match.homeScore = fsEntry.homeScore;
      match.awayScore = fsEntry.awayScore;
    }
  }

  // Final invariant: 1st-half score can NEVER exceed total match score
  const ht = parseHalfTimeTuple(match.halfTimeScore);
  if (ht && match.homeScore !== undefined && match.awayScore !== undefined) {
    if (ht[0] > match.homeScore || ht[1] > match.awayScore) {
      if (evCurrentScore && evCurrentScore.home >= ht[0] && evCurrentScore.away >= ht[1]) {
        match.homeScore = evCurrentScore.home;
        match.awayScore = evCurrentScore.away;
      } else if (
        fsEntry &&
        fsEntry.homeScore !== undefined &&
        fsEntry.awayScore !== undefined &&
        fsEntry.homeScore >= ht[0] &&
        fsEntry.awayScore >= ht[1]
      ) {
        match.homeScore = fsEntry.homeScore;
        match.awayScore = fsEntry.awayScore;
      } else {
        match.halfTimeScore = undefined;
      }
    }
  }
}

export function parseFsIndexFeed(raw: string): FlashscoreIndexEntry[] {
  const entries: FlashscoreIndexEntry[] = [];
  const chunks = raw.split('~AA÷');
  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    const endId = chunk.indexOf('¬');
    const id = endId === -1 ? chunk : chunk.slice(0, endId);
    if (!id) continue;
    const home = readFsField(chunk, 'AE');
    const away = readFsField(chunk, 'AF');
    if (!home || !away) continue;
    const startTs = Number(readFsField(chunk, 'AD') || 0);
    const ab = readFsField(chunk, 'AB');
    const ac = readFsField(chunk, 'AC');
    const agStr = readFsField(chunk, 'AG');
    const ahStr = readFsField(chunk, 'AH');
    const homeScore = agStr !== '' && !Number.isNaN(Number(agStr)) ? Number(agStr) : undefined;
    const awayScore = ahStr !== '' && !Number.isNaN(Number(ahStr)) ? Number(ahStr) : undefined;

    // Flashscore index feed protocol:
    // AG/AH = current/final score; BC/BD = 2nd-half score; AS = winner code (0/1/2); AT/AU = full-time copy.
    const isExtraOrPen = ['6', '7', '8', '10', '11', '42', '43', '46'].includes(ac);
    const baStr = readFsField(chunk, 'BA');
    const bbStr = readFsField(chunk, 'BB');
    const bcStr = readFsField(chunk, 'BC');
    const bdStr = readFsField(chunk, 'BD');

    let halfTimeScore: string | undefined;
    if (
      baStr !== '' &&
      bbStr !== '' &&
      !Number.isNaN(Number(baStr)) &&
      !Number.isNaN(Number(bbStr)) &&
      homeScore !== undefined &&
      awayScore !== undefined &&
      Number(baStr) <= homeScore &&
      Number(bbStr) <= awayScore
    ) {
      halfTimeScore = `${baStr}:${bbStr}`;
    } else if (
      !isExtraOrPen &&
      bcStr !== '' &&
      bdStr !== '' &&
      !Number.isNaN(Number(bcStr)) &&
      !Number.isNaN(Number(bdStr)) &&
      homeScore !== undefined &&
      awayScore !== undefined &&
      Number(bcStr) <= homeScore &&
      Number(bdStr) <= awayScore
    ) {
      halfTimeScore = `${homeScore - Number(bcStr)}:${awayScore - Number(bdStr)}`;
    } else if (
      ab === '2' &&
      ['12', '38', '17', '18'].includes(ac) &&
      homeScore !== undefined &&
      awayScore !== undefined
    ) {
      halfTimeScore = `${homeScore}:${awayScore}`;
    }

    entries.push({ id, home, away, startTs, ab, homeScore, awayScore, halfTimeScore });
  }
  return entries;
}

async function getFlashscoreIndex(): Promise<FlashscoreIndexEntry[]> {
  const now = Date.now();
  if (fsIndexCache && now - fsIndexCache.time < FS_INDEX_TTL_MS && fsIndexCache.entries.length > 0) {
    return fsIndexCache.entries;
  }

  // Fetch live/today + tomorrow feeds in parallel for broad coverage
  const urls = [
    'https://global.flashscore.ninja/2/x/feed/f_1_0_3_en_1',
    'https://global.flashscore.ninja/5/x/feed/f_1_0_2_en_1',
    'https://global.flashscore.ninja/5/x/feed/f_1_1_2_en_1'
  ];

  const results = await Promise.all(
    urls.map((u) => enricherFetchText(u, FLASHSCORE_HEADERS, 4500))
  );

  const byId = new Map<string, FlashscoreIndexEntry>();
  for (const txt of results) {
    if (!txt) continue;
    for (const e of parseFsIndexFeed(txt)) {
      if (!byId.has(e.id)) byId.set(e.id, e);
    }
  }

  const entries = Array.from(byId.values());
  if (entries.length > 0) {
    fsIndexCache = { time: now, entries };
  }
  return entries;
}

export async function resolveFlashscoreId(match: MatchAnalysis): Promise<FlashscoreIndexEntry | null> {
  if (match.externalIds?.flashscoreId) {
    return {
      id: match.externalIds.flashscoreId,
      home: match.homeTeam,
      away: match.awayTeam,
      startTs: Math.floor(new Date(match.startTime).getTime() / 1000) || 0,
      ab: match.status === 'live' ? '2' : match.status === 'finished' ? '3' : '1'
    };
  }
  if (match.id.startsWith('fs-')) {
    const rawId = match.id.slice(3);
    if (rawId && !rawId.includes('-')) {
      return {
        id: rawId,
        home: match.homeTeam,
        away: match.awayTeam,
        startTs: Math.floor(new Date(match.startTime).getTime() / 1000) || 0,
        ab: match.status === 'live' ? '2' : match.status === 'finished' ? '3' : '1'
      };
    }
  }

  const entries = await getFlashscoreIndex();
  if (entries.length === 0) return null;

  const targetTs = new Date(match.startTime).getTime() / 1000 || 0;
  let best: FlashscoreIndexEntry | null = null;
  let bestScore = 0;

  for (const e of entries) {
    // Allow matching within 36 hours so timezone differences don't break lookup
    if (targetTs > 0 && e.startTs > 0 && Math.abs(targetTs - e.startTs) > 36 * 3600) {
      continue;
    }

    const hScore = teamMatchScore(match.homeTeam, e.home);
    if (hScore < 0.65) continue;
    const aScore = teamMatchScore(match.awayTeam, e.away);
    if (aScore < 0.65) continue;

    let combined = (hScore + aScore) / 2;
    // Small bonus if kickoff timestamps are close
    if (targetTs > 0 && e.startTs > 0 && Math.abs(targetTs - e.startTs) <= 3 * 3600) {
      combined += 0.08;
    }
    // Small bonus if both live
    if (match.status === 'live' && e.ab === '2') {
      combined += 0.05;
    }

    if (combined > bestScore) {
      bestScore = combined;
      best = e;
    }
  }

  return best;
}

interface RealFormAndH2H {
  homeTeamStats: TeamFormStats;
  awayTeamStats: TeamFormStats;
  h2h: H2HSummary;
  source: string;
}

function formatDateFromUnix(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '';
  const d = new Date(sec * 1000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function cleanFsTeamDisplay(name: string): string {
  return name.replace(/^\*/, '').replace(/\s+/g, ' ').trim();
}

function buildTeamStatsFromRealMatches(
  teamName: string,
  recentMatchesNewestFirst: TeamRecentMatch[]
): TeamFormStats {
  const sample = recentMatchesNewestFirst.slice(0, 10);
  const last5NewestFirst = sample.slice(0, 5);
  // Display oldest -> newest left-to-right (matches OneSports / SofaScore / Flashscore standard)
  const form: ('W' | 'D' | 'L')[] = [...last5NewestFirst].reverse().map((m) => m.result);

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsScoredTotal = 0;
  let goalsConcededTotal = 0;
  let cleanSheets = 0;
  let failedToScore = 0;

  let homeM = 0;
  let homeS = 0;
  let homeC = 0;
  let awayM = 0;
  let awayS = 0;
  let awayC = 0;

  for (const m of sample) {
    if (m.result === 'W') wins += 1;
    else if (m.result === 'D') draws += 1;
    else losses += 1;
    goalsScoredTotal += m.goalsScored;
    goalsConcededTotal += m.goalsConceded;
    if (m.goalsConceded === 0) cleanSheets += 1;
    if (m.goalsScored === 0) failedToScore += 1;

    if (m.isHome) {
      homeM += 1;
      homeS += m.goalsScored;
      homeC += m.goalsConceded;
    } else {
      awayM += 1;
      awayS += m.goalsScored;
      awayC += m.goalsConceded;
    }
  }

  const n = sample.length;
  return {
    teamName,
    form,
    matchesPlayed: n,
    wins,
    draws,
    losses,
    goalsScoredTotal,
    goalsConcededTotal,
    avgGoalsScored: n > 0 ? Number((goalsScoredTotal / n).toFixed(2)) : 0,
    avgGoalsConceded: n > 0 ? Number((goalsConcededTotal / n).toFixed(2)) : 0,
    cleanSheets,
    failedToScore,
    homeStats: {
      matches: homeM,
      scored: homeS,
      conceded: homeC,
      avgScored: homeM > 0 ? Number((homeS / homeM).toFixed(2)) : 0,
      avgConceded: homeM > 0 ? Number((homeC / homeM).toFixed(2)) : 0
    },
    awayStats: {
      matches: awayM,
      scored: awayS,
      conceded: awayC,
      avgScored: awayM > 0 ? Number((awayS / awayM).toFixed(2)) : 0,
      avgConceded: awayM > 0 ? Number((awayC / awayM).toFixed(2)) : 0
    },
    matches: sample,
    isReal: n > 0
  };
}

function buildH2HFromRealMatches(
  targetHomeTeam: string,
  targetAwayTeam: string,
  rawH2H: Array<{
    id: string;
    ts: number;
    tournament: string;
    homeRaw: string;
    awayRaw: string;
    homeScore: number;
    awayScore: number;
  }>
): H2HSummary {
  const sample = rawH2H.slice(0, 20);
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let homeGoalsScored = 0;
  let awayGoalsScored = 0;
  let bttsCount = 0;
  let over25Count = 0;
  let totalGoalsSum = 0;

  const matches: H2HMatch[] = sample.map((item) => {
    const hName = cleanFsTeamDisplay(item.homeRaw);
    const aName = cleanFsTeamDisplay(item.awayRaw);
    const totalGoals = item.homeScore + item.awayScore;
    totalGoalsSum += totalGoals;
    if (item.homeScore > 0 && item.awayScore > 0) bttsCount += 1;
    if (totalGoals >= 3) over25Count += 1;

    // Determine whether targetHomeTeam was listed as home or away in this historical fixture
    const scoreHomeAsHome = teamMatchScore(targetHomeTeam, hName);
    const scoreHomeAsAway = teamMatchScore(targetHomeTeam, aName);
    const targetHomeWasHome =
      scoreHomeAsHome >= scoreHomeAsAway
        ? true
        : teamMatchScore(targetAwayTeam, hName) > scoreHomeAsHome
        ? false
        : true;

    const thScore = targetHomeWasHome ? item.homeScore : item.awayScore;
    const taScore = targetHomeWasHome ? item.awayScore : item.homeScore;
    homeGoalsScored += thScore;
    awayGoalsScored += taScore;
    if (thScore > taScore) homeWins += 1;
    else if (thScore < taScore) awayWins += 1;
    else draws += 1;

    return {
      id: item.id,
      date: formatDateFromUnix(item.ts),
      tournament: item.tournament,
      homeTeam: hName,
      awayTeam: aName,
      homeScore: item.homeScore,
      awayScore: item.awayScore,
      totalGoals
    };
  });

  const n = matches.length;
  return {
    totalMatches: n,
    homeWins,
    draws,
    awayWins,
    homeGoalsScored,
    awayGoalsScored,
    avgTotalGoals: n > 0 ? Number((totalGoalsSum / n).toFixed(2)) : 0,
    bttsPercent: n > 0 ? Math.round((bttsCount / n) * 100) : 0,
    over25Percent: n > 0 ? Math.round((over25Count / n) * 100) : 0,
    matches,
    isReal: n > 0
  };
}

export async function fetchFlashscoreRealFormAndH2H(
  fsId: string,
  homeTeamLabel: string,
  awayTeamLabel: string
): Promise<RealFormAndH2H | null> {
  if (!fsId) return null;
  const now = Date.now();
  const cached = h2hFormCache.get(`fs:${fsId}`);
  if (cached && now - cached.time < H2H_FORM_TTL_MS) {
    return cached.data;
  }

  const txt = await enricherFetchText(
    `https://global.flashscore.ninja/5/x/feed/df_hh_1_${encodeURIComponent(fsId)}`,
    FLASHSCORE_HEADERS,
    5000
  );
  if (!txt || txt.length < 40) {
    h2hFormCache.set(`fs:${fsId}`, null, now - H2H_FORM_TTL_MS + 60_000);
    return null;
  }

  const kaSections = txt.split(/(?:^|~)KA÷/).slice(1);
  const overallSection = kaSections.find((s) => /^Overall¬/i.test(s)) || kaSections[0];
  if (!overallSection) return null;

  const kbGroups = overallSection.split('~KB÷').slice(1);
  const teamGroups: Array<{ title: string; rawChunks: string[] }> = [];
  let h2hRawChunks: string[] = [];

  for (const g of kbGroups) {
    const endTitle = g.indexOf('¬');
    const title = (endTitle === -1 ? g : g.slice(0, endTitle)).trim();
    const matchChunks = g.split('~KC÷').slice(1);
    if (/head[- ]to[- ]head/i.test(title)) {
      h2hRawChunks = matchChunks;
    } else if (/^last matches/i.test(title)) {
      teamGroups.push({ title, rawChunks: matchChunks });
    }
  }

  const parseRecentChunk = (m: string, idx: number, prefix: string): TeamRecentMatch | null => {
    const endTs = m.indexOf('¬');
    const ts = Number(endTs === -1 ? m : m.slice(0, endTs));
    const kuStr = readFsField(m, 'KU');
    const ktStr = readFsField(m, 'KT');
    let homeScore = kuStr !== '' ? Number(kuStr) : NaN;
    let awayScore = ktStr !== '' ? Number(ktStr) : NaN;
    if (Number.isNaN(homeScore) || Number.isNaN(awayScore)) {
      const kl = readFsField(m, 'KL');
      const km = kl.match(/(\d+)\s*:\s*(\d+)/);
      if (!km) return null;
      homeScore = Number(km[1]);
      awayScore = Number(km[2]);
    }

    const rawHome = readFsField(m, 'KJ');
    const rawAway = readFsField(m, 'KK');
    const ks = readFsField(m, 'KS').toLowerCase(); // 'home' | 'away'
    const wis = readFsField(m, 'WIS').toLowerCase(); // 'w' | 'd' | 'l'
    const isHome = ks === 'home' ? true : ks === 'away' ? false : rawHome.startsWith('*');
    const goalsScored = isHome ? homeScore : awayScore;
    const goalsConceded = isHome ? awayScore : homeScore;
    const result: 'W' | 'D' | 'L' =
      wis === 'w' || goalsScored > goalsConceded
        ? 'W'
        : wis === 'l' || goalsScored < goalsConceded
        ? 'L'
        : 'D';

    const opponent = cleanFsTeamDisplay(isHome ? rawAway : rawHome);
    const kp = readFsField(m, 'KP') || `${idx}`;
    const country = readFsField(m, 'KH');
    const league = readFsField(m, 'KF');
    const tournament = country && league ? `${country}: ${league}` : league || country || '';

    return {
      id: `${prefix}-${kp}`,
      date: formatDateFromUnix(ts),
      tournament,
      opponent,
      isHome,
      score: `${homeScore}:${awayScore}`,
      goalsScored,
      goalsConceded,
      result,
      totalGoals: homeScore + awayScore
    };
  };

  const homeMatches = (teamGroups[0]?.rawChunks || [])
    .map((m, i) => parseRecentChunk(m, i, `fs-rh-${fsId}`))
    .filter((x): x is TeamRecentMatch => Boolean(x));

  const awayMatches = (teamGroups[1]?.rawChunks || [])
    .map((m, i) => parseRecentChunk(m, i, `fs-ra-${fsId}`))
    .filter((x): x is TeamRecentMatch => Boolean(x));

  const h2hParsed = h2hRawChunks
    .map((m, i) => {
      const endTs = m.indexOf('¬');
      const ts = Number(endTs === -1 ? m : m.slice(0, endTs));
      const kuStr = readFsField(m, 'KU');
      const ktStr = readFsField(m, 'KT');
      let homeScore = kuStr !== '' ? Number(kuStr) : NaN;
      let awayScore = ktStr !== '' ? Number(ktStr) : NaN;
      if (Number.isNaN(homeScore) || Number.isNaN(awayScore)) {
        const kl = readFsField(m, 'KL');
        const km = kl.match(/(\d+)\s*:\s*(\d+)/);
        if (!km) return null;
        homeScore = Number(km[1]);
        awayScore = Number(km[2]);
      }
      const kp = readFsField(m, 'KP') || `${i}`;
      const country = readFsField(m, 'KH');
      const league = readFsField(m, 'KF');
      return {
        id: `fs-h2h-${kp}`,
        ts,
        tournament: country && league ? `${country}: ${league}` : league || country || '',
        homeRaw: readFsField(m, 'KJ'),
        awayRaw: readFsField(m, 'KK'),
        homeScore,
        awayScore
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Verify group[0] actually belongs to home team vs away team in case order differs
  let homeGroupMatches = homeMatches;
  let awayGroupMatches = awayMatches;
  if (teamGroups.length >= 2) {
    const t0 = teamGroups[0].title.replace(/^last matches:\s*/i, '');
    const t1 = teamGroups[1].title.replace(/^last matches:\s*/i, '');
    const direct = teamMatchScore(homeTeamLabel, t0) + teamMatchScore(awayTeamLabel, t1);
    const swapped = teamMatchScore(homeTeamLabel, t1) + teamMatchScore(awayTeamLabel, t0);
    if (swapped > direct + 0.15) {
      homeGroupMatches = awayMatches;
      awayGroupMatches = homeMatches;
    }
  }

  const data: RealFormAndH2H = {
    homeTeamStats: buildTeamStatsFromRealMatches(homeTeamLabel, homeGroupMatches),
    awayTeamStats: buildTeamStatsFromRealMatches(awayTeamLabel, awayGroupMatches),
    h2h: buildH2HFromRealMatches(homeTeamLabel, awayTeamLabel, h2hParsed),
    source: 'Flashscore'
  };

  h2hFormCache.set(`fs:${fsId}`, data, now);
  return data;
}

function parseFsStatValue(raw: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/,/g, '.').trim();
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}

export async function fetchFlashscoreRealLiveStats(fsId: string): Promise<LiveMatchStats | null> {
  if (!fsId) return null;
  const now = Date.now();
  const cached = fsLiveStatsCache.get(fsId);
  if (cached && now - cached.time < FS_LIVE_STATS_TTL_MS) {
    return cached.data;
  }

  const txt = await enricherFetchText(
    `https://global.flashscore.ninja/5/x/feed/df_st_1_${encodeURIComponent(fsId)}`,
    FLASHSCORE_HEADERS,
    4000
  );
  if (!txt || txt.length < 20) {
    fsLiveStatsCache.set(fsId, null, now);
    return null;
  }

  const periods = txt.split(/(?:^|~)SE÷/).slice(1);
  const matchPeriod = periods.find((p) => /^Match¬/i.test(p)) || periods[0];
  if (!matchPeriod) return null;

  const stats: LiveMatchStats = {
    isReal: true,
    source: 'Flashscore Live',
    updatedAt: now
  };
  let foundAny = false;

  const rows = matchPeriod.split('~SD÷').slice(1);
  for (const row of rows) {
    const label = readFsField(row, 'SG').toLowerCase().trim();
    const hv = parseFsStatValue(readFsField(row, 'SH'));
    const av = parseFsStatValue(readFsField(row, 'SI'));
    if (hv === undefined || av === undefined) continue;

    if (label === 'expected goals (xg)' || label === 'xg') {
      stats.homeXg = hv;
      stats.awayXg = av;
      foundAny = true;
    } else if (label === 'ball possession') {
      stats.homePossession = hv;
      stats.awayPossession = av;
      foundAny = true;
    } else if (label === 'total shots') {
      stats.homeShots = hv;
      stats.awayShots = av;
      foundAny = true;
    } else if (label === 'shots on target') {
      stats.homeShotsOnTarget = hv;
      stats.awayShotsOnTarget = av;
      foundAny = true;
    } else if (label === 'corner kicks' || label === 'corners') {
      stats.homeCorners = hv;
      stats.awayCorners = av;
      foundAny = true;
    } else if (label === 'yellow cards') {
      stats.homeYellowCards = hv;
      stats.awayYellowCards = av;
      foundAny = true;
    } else if (label === 'red cards') {
      stats.homeRedCards = hv;
      stats.awayRedCards = av;
      foundAny = true;
    } else if (label === 'dangerous attacks' || label === 'touches in opposition box' || label === 'big chances') {
      if (label === 'dangerous attacks') {
        stats.homeDangerousAttacks = hv;
        stats.awayDangerousAttacks = av;
      } else if (stats.homeDangerousAttacks === undefined) {
        stats.homeDangerousAttacks = hv;
        stats.awayDangerousAttacks = av;
      }
      foundAny = true;
    }
  }

  const finalData = foundAny ? stats : null;
  fsLiveStatsCache.set(fsId, finalData, now);
  return finalData;
}

export function parseFlashscoreEventsText(txt: string): FlashscoreEventsBundle {
  let halfTimeScore: string | undefined;
  let totalHome = 0;
  let totalAway = 0;
  let hasPeriodScore = false;
  const events: MatchLiveEvent[] = [];

  const halfBlocks = txt.split(/(?:^|~)AC÷/).slice(1);
  for (const hb of halfBlocks) {
    const endTitle = hb.indexOf('¬');
    const halfTitle = (endTitle === -1 ? hb : hb.slice(0, endTitle)).toLowerCase();
    // Flashscore df_sui_1_ protocol: IG = HOME goals in period, IH = AWAY goals in period
    const igRaw = readFsField(hb, 'IG');
    const ihRaw = readFsField(hb, 'IH');
    const hasIgIh = igRaw !== '' && ihRaw !== '' && !Number.isNaN(Number(igRaw)) && !Number.isNaN(Number(ihRaw));
    if (hasIgIh) {
      const pHome = Number(igRaw);
      const pAway = Number(ihRaw);
      if (halfTitle.includes('1st half')) {
        halfTimeScore = `${pHome}:${pAway}`;
      }
      // Sum 1st Half + 2nd Half + Extra Time (exclude Penalties shootout)
      if (
        (halfTitle.includes('1st half') || halfTitle.includes('2nd half') || halfTitle.includes('extra time')) &&
        !halfTitle.includes('penalt')
      ) {
        totalHome += pHome;
        totalAway += pAway;
        hasPeriodScore = true;
      }
    }

    const items = hb.split('~III÷').slice(1);
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const itemId = item.split('¬')[0] || `${idx}`;
      const ia = readFsField(item, 'IA'); // '1' = home, '2' = away
      const team: 'home' | 'away' = ia === '2' ? 'away' : 'home';
      const minRaw = readFsField(item, 'IB');
      const minMatch = minRaw.match(/\d+/);
      const minute = minMatch ? Number(minMatch[0]) : 0;
      const player = readFsField(item, 'IF') || '';

      // Detect event type from IE/IK tags
      const hasGoal = /IK÷(?:Goal|Own Goal)¬/i.test(item);
      const hasPenalty = /IK÷Penalty¬/i.test(item);
      const hasRed = /IK÷(?:Red Card|Yellow\/Red Card)¬/i.test(item);
      const hasYellow = /IK÷Yellow Card¬/i.test(item);

      if (hasPenalty) {
        events.push({
          id: `fs-ev-${itemId}`,
          minute,
          type: 'penalty',
          team,
          player,
          description: `Пенальти (${minRaw || `${minute}'`})`
        });
      } else if (hasGoal) {
        const isOwn = /IK÷Own Goal¬/i.test(item);
        events.push({
          id: `fs-ev-${itemId}`,
          minute,
          type: 'goal',
          team,
          player,
          description: isOwn ? `Автогол (${minRaw || `${minute}'`})` : `Гол (${minRaw || `${minute}'`})`
        });
      } else if (hasRed) {
        events.push({
          id: `fs-ev-${itemId}`,
          minute,
          type: 'red_card',
          team,
          player,
          description: `Красная карточка (${minRaw || `${minute}'`})`
        });
      } else if (hasYellow) {
        events.push({
          id: `fs-ev-${itemId}`,
          minute,
          type: 'yellow_card',
          team,
          player,
          description: `Жёлтая карточка (${minRaw || `${minute}'`})`
        });
      }
    }
  }

  events.sort((a, b) => a.minute - b.minute);
  return {
    events,
    halfTimeScore,
    currentScore: hasPeriodScore ? { home: totalHome, away: totalAway } : undefined
  };
}

export async function fetchFlashscoreRealEvents(
  fsId: string
): Promise<FlashscoreEventsBundle | null> {
  if (!fsId) return null;
  const now = Date.now();
  const cached = fsEventsCache.get(fsId, now);
  if (cached) {
    return cached.data;
  }

  const txt = await enricherFetchText(
    `https://global.flashscore.ninja/5/x/feed/df_sui_1_${encodeURIComponent(fsId)}`,
    FLASHSCORE_HEADERS,
    4000
  );
  if (!txt || txt.length < 20) {
    fsEventsCache.set(fsId, null, now);
    return null;
  }

  const res = parseFlashscoreEventsText(txt);
  fsEventsCache.set(fsId, res, now);
  return res;
}

// =========================================================================
// 3. ESPN Team Schedule & Summary Fallback (when Flashscore has no match)
// =========================================================================

async function fetchEspnTeamRecentMatches(
  teamId: string,
  teamLabel: string
): Promise<TeamRecentMatch[]> {
  if (!teamId) return [];
  const data = await enricherFetchJson(
    `https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/${encodeURIComponent(teamId)}/schedule`,
    { 'User-Agent': 'Mozilla/5.0' },
    4500
  );
  const events: any[] = Array.isArray(data?.events) ? data.events : [];
  const completed = events
    .filter((ev) => ev?.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 10);

  const out: TeamRecentMatch[] = [];
  for (const ev of completed) {
    const comp = ev.competitions?.[0];
    const competitors: any[] = comp?.competitors || [];
    if (competitors.length < 2) continue;
    const me = competitors.find((c) => String(c.team?.id) === String(teamId));
    const opp = competitors.find((c) => String(c.team?.id) !== String(teamId));
    if (!me || !opp) continue;

    const myScore = Number(me.score?.value ?? me.score ?? NaN);
    const oppScore = Number(opp.score?.value ?? opp.score ?? NaN);
    if (Number.isNaN(myScore) || Number.isNaN(oppScore)) continue;

    const isHome = me.homeAway === 'home';
    const d = new Date(ev.date);
    const dateStr = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
    const result: 'W' | 'D' | 'L' = myScore > oppScore ? 'W' : myScore < oppScore ? 'L' : 'D';
    out.push({
      id: `espn-rec-${ev.id}-${teamId}`,
      date: dateStr,
      tournament: ev.league?.name || ev.season?.slug || '',
      opponent: opp.team?.displayName || opp.team?.shortDisplayName || teamLabel,
      isHome,
      score: isHome ? `${myScore}:${oppScore}` : `${oppScore}:${myScore}`,
      goalsScored: myScore,
      goalsConceded: oppScore,
      result,
      totalGoals: myScore + oppScore
    });
  }
  return out;
}

async function fetchEspnLiveStatsAndEvents(
  espnEventId: string
): Promise<{ liveStats: LiveMatchStats | null; events: MatchLiveEvent[]; halfTimeScore?: string } | null> {
  if (!espnEventId) return null;
  const data = await enricherFetchJson(
    `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(espnEventId)}`,
    { 'User-Agent': 'Mozilla/5.0' },
    4500
  );
  if (!data) return null;

  let liveStats: LiveMatchStats | null = null;
  const teams: any[] = data?.boxscore?.teams || [];
  if (teams.length >= 2) {
    const hb = teams.find((t: any) => t?.homeAway === 'home') || teams[0];
    const ab = teams.find((t: any) => t?.homeAway === 'away') || teams[1];
    const readMap = (box: any): Record<string, number> => {
      const m: Record<string, number> = {};
      for (const s of box?.statistics || []) {
        const val = parseFsStatValue(String(s?.displayValue ?? s?.value ?? ''));
        if (val !== undefined) m[String(s?.name || '').toLowerCase()] = val;
      }
      return m;
    };
    const hm = readMap(hb);
    const am = readMap(ab);
    if (
      hm.totalshots !== undefined ||
      hm.shotsongoal !== undefined ||
      hm.woncorners !== undefined ||
      hm.possessionpct !== undefined
    ) {
      liveStats = {
        isReal: true,
        source: 'ESPN Live Stats',
        updatedAt: Date.now(),
        homeShots: hm.totalshots,
        awayShots: am.totalshots,
        homeShotsOnTarget: hm.shotsongoal,
        awayShotsOnTarget: am.shotsongoal,
        homeCorners: hm.woncorners,
        awayCorners: am.woncorners,
        homePossession: hm.possessionpct,
        awayPossession: am.possessionpct,
        homeRedCards: hm.redcards ?? 0,
        awayRedCards: am.redcards ?? 0,
        homeYellowCards: hm.yellowcards ?? 0,
        awayYellowCards: am.yellowcards ?? 0
      };
    }
  }

  const homeTeamId = String(teams.find((t: any) => t?.homeAway === 'home')?.team?.id || '');
  const events: MatchLiveEvent[] = [];
  for (const ke of data?.keyEvents || []) {
    const typeText = String(ke?.type?.type || ke?.type?.text || '').toLowerCase();
    const isGoal = Boolean(ke?.scoringPlay) || typeText.includes('goal');
    const isPen = typeText.includes('penalty');
    const isRed = typeText.includes('red-card') || typeText.includes('red card');
    const isYellow = typeText.includes('yellow-card') || typeText.includes('yellow card');
    if (!isGoal && !isPen && !isRed && !isYellow) continue;
    const minMatch = String(ke?.clock?.displayValue || '').match(/\d+/);
    const minute = minMatch ? Number(minMatch[0]) : 0;
    const team: 'home' | 'away' =
      homeTeamId && String(ke?.team?.id) === homeTeamId ? 'home' : 'away';
    const player =
      ke?.participants?.[0]?.athlete?.displayName || ke?.shortText || ke?.text || '';
    events.push({
      id: `espn-ev-${ke.id || minute}`,
      minute,
      type: isPen && isGoal ? 'penalty' : isGoal ? 'goal' : isRed ? 'red_card' : 'yellow_card',
      team,
      player,
      description: ke?.shortText || ke?.text
    });
  }

  return { liveStats, events };
}

// =========================================================================
// 4. Recalculate Match Probabilities & Intervals from REAL Stats
// =========================================================================

function recalibrateMetricsFromRealStats(match: MatchAnalysis): void {
  const hs = match.homeTeamStats;
  const as = match.awayTeamStats;
  const h2h = match.h2h;
  const hasRealHome = Boolean(hs?.isReal && hs.matchesPlayed >= 3);
  const hasRealAway = Boolean(as?.isReal && as.matchesPlayed >= 3);
  const hasRealH2H = Boolean(h2h?.isReal && h2h.totalMatches >= 2);
  if (!hasRealHome && !hasRealAway && !hasRealH2H) return;

  const hAvgScored = hasRealHome ? hs.avgGoalsScored : 1.3;
  const hAvgConceded = hasRealHome ? hs.avgGoalsConceded : 1.2;
  const aAvgScored = hasRealAway ? as.avgGoalsScored : 1.2;
  const aAvgConceded = hasRealAway ? as.avgGoalsConceded : 1.3;
  const hHomeScored = hasRealHome && hs.homeStats.matches >= 2 ? hs.homeStats.avgScored : hAvgScored;
  const aRoadConceded = hasRealAway && as.awayStats.matches >= 2 ? as.awayStats.avgConceded : aAvgConceded;
  const h2hAvgTotal = hasRealH2H ? h2h.avgTotalGoals : (hAvgScored + hAvgConceded + aAvgScored + aAvgConceded) / 2;
  const h2hOver25Pct = hasRealH2H ? h2h.over25Percent : 50;

  // Empirical Over 2.5 % from actual recent matches + H2H
  const combinedRecent = [...(hasRealHome ? hs.matches : []), ...(hasRealAway ? as.matches : [])];
  const recentOver25 =
    combinedRecent.length > 0
      ? Math.round((combinedRecent.filter((m) => m.totalGoals >= 3).length / combinedRecent.length) * 100)
      : 50;
  const recentOver15 =
    combinedRecent.length > 0
      ? Math.round((combinedRecent.filter((m) => m.totalGoals >= 2).length / combinedRecent.length) * 100)
      : 72;
  const recentBtts =
    combinedRecent.length > 0
      ? Math.round(
          (combinedRecent.filter((m) => m.goalsScored > 0 && m.goalsConceded > 0).length /
            combinedRecent.length) *
            100
        )
      : 50;

  const predTotalOver25 = hasRealH2H
    ? Math.round(recentOver25 * 0.65 + h2hOver25Pct * 0.35)
    : recentOver25;
  const predBTTS = hasRealH2H
    ? Math.round(recentBtts * 0.65 + h2h.bttsPercent * 0.35)
    : recentBtts;

  // Market implied signal (only if real bookmaker odds exist)
  const over25Odd = match.isRealOdds && match.odds?.totalOver25 ? match.odds.totalOver25 : 1.9;
  const seed = Math.abs(
    Array.from(match.id).reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7)
  ) % 9999;

  const actualGoalMinutes = (match.liveEvents || [])
    .filter((e) => (e.type === 'goal' || e.type === 'penalty') && e.minute > 0)
    .map((e) => e.minute);

  const builtIntervals = buildContextAwareIntervals({
    seed,
    tournament: match.tournament,
    homeWinOdd: match.odds?.homeWin || 2.5,
    drawOdd: match.odds?.draw || 3.3,
    awayWinOdd: match.odds?.awayWin || 2.7,
    over25Odd,
    homeAvgScored: hAvgScored,
    homeAvgConceded: hAvgConceded,
    awayAvgScored: aAvgScored,
    awayAvgConceded: aAvgConceded,
    homeAtHomeAvgScored: hHomeScored,
    awayOnRoadAvgConceded: aRoadConceded,
    h2hAvgTotal,
    h2hOver25Percent: h2hOver25Pct,
    h2hMatchesCount: hasRealH2H ? h2h.totalMatches : undefined,
    homeMatchesPlayed: hasRealHome ? hs.matchesPlayed : undefined,
    awayMatchesPlayed: hasRealAway ? as.matchesPlayed : undefined,
    actualGoalMinutes: actualGoalMinutes.length > 0 ? actualGoalMinutes : undefined
  });
  const { earlyGoalAnalysis } = builtIntervals;

  const sampleParts: string[] = [];
  if (hasRealHome) sampleParts.push(`${hs.matchesPlayed} игр ${match.homeTeam}`);
  if (hasRealAway) sampleParts.push(`${as.matchesPlayed} игр ${match.awayTeam}`);
  if (hasRealH2H) sampleParts.push(`${h2h.totalMatches} H2H`);

  match.intervals15 = {
    intervals: builtIntervals.intervals,
    firstHalfHomePercent: builtIntervals.firstHalfHomePercent,
    firstHalfAwayPercent: builtIntervals.firstHalfAwayPercent,
    secondHalfHomePercent: builtIntervals.secondHalfHomePercent,
    secondHalfAwayPercent: builtIntervals.secondHalfAwayPercent,
    lateGoalRiskPercent: builtIntervals.lateGoalRiskPercent
  };
  match.metrics = {
    ...match.metrics,
    predTotalOver25: Math.max(5, Math.min(95, predTotalOver25)),
    predTotalOver15: Math.max(predTotalOver25, Math.min(98, recentOver15)),
    predBTTS: Math.max(5, Math.min(95, predBTTS)),
    firstHalfGoalProb: Math.min(92, Math.max(25, Math.round(earlyGoalAnalysis.earlyGoalProb30 + 8))),
    secondHalfGoalProb: Math.min(95, Math.max(35, Math.round(Math.max(recentOver15, 55) * 0.85 + 12))),
    highestScoringInterval: earlyGoalAnalysis.peakIntervalLabel,
    dangerLevel: predTotalOver25 >= 68 || earlyGoalAnalysis.strength === 'very_high' ? 'high' : predTotalOver25 >= 45 ? 'medium' : 'low',
    forecastNote: `Реальная выборка (${sampleParts.join(', ')}). Ср. тотал H2H: ${h2hAvgTotal.toFixed(2)}. ТБ 2.5: ${predTotalOver25}%. ОЗ: ${predBTTS}%.`,
    earlyGoalAnalysis
  };
}

// =========================================================================
// 5. Public Enrichment Functions
// =========================================================================

export async function enrichSingleMatch(inputMatch: MatchAnalysis): Promise<MatchAnalysis> {
  const match: MatchAnalysis = {
    ...inputMatch,
    homeTeamStats: { ...inputMatch.homeTeamStats },
    awayTeamStats: { ...inputMatch.awayTeamStats },
    h2h: { ...inputMatch.h2h },
    externalIds: { ...(inputMatch.externalIds || {}) }
  };

  // 1. Try Flashscore cross-source resolution (works for Fonbet, BetBoom, Flashscore, LiveScore, SofaScore, ESPN!)
  const fsEntry = await resolveFlashscoreId(match);
  if (fsEntry) {
    match.externalIds!.flashscoreId = fsEntry.id;

    // Fetch real H2H + Form + live stats + live events in parallel
    const shouldFetchLive = match.status === 'live' || match.status === 'finished';
    const [formAndH2H, liveStats, evBundle] = await Promise.all([
      fetchFlashscoreRealFormAndH2H(fsEntry.id, match.homeTeam, match.awayTeam),
      shouldFetchLive ? fetchFlashscoreRealLiveStats(fsEntry.id) : Promise.resolve(null),
      shouldFetchLive ? fetchFlashscoreRealEvents(fsEntry.id) : Promise.resolve(null)
    ]);

    if (formAndH2H) {
      if (formAndH2H.homeTeamStats.isReal) {
        match.homeTeamStats = formAndH2H.homeTeamStats;
      }
      if (formAndH2H.awayTeamStats.isReal) {
        match.awayTeamStats = formAndH2H.awayTeamStats;
      }
      if (formAndH2H.h2h.isReal) {
        match.h2h = formAndH2H.h2h;
      }
      match.isRealForm = Boolean(match.homeTeamStats.isReal || match.awayTeamStats.isReal);
      match.isRealH2H = Boolean(match.h2h.isReal);
      match.statsSource = formAndH2H.source;
    }

    if (liveStats) {
      match.liveStats = liveStats;
    }

    if (evBundle) {
      if (evBundle.halfTimeScore) {
        match.halfTimeScore = evBundle.halfTimeScore;
      } else if (fsEntry.halfTimeScore) {
        match.halfTimeScore = fsEntry.halfTimeScore;
      }
      if (evBundle.events.length > 0) {
        match.liveEvents = evBundle.events;
        match.isRealEvents = true;
      }
    } else if (fsEntry.halfTimeScore && !match.halfTimeScore) {
      match.halfTimeScore = fsEntry.halfTimeScore;
    }

    reconcileScoreAndHalfTime(match, evBundle?.currentScore, fsEntry);

    // Sync accurate red/yellow cards from live events if stats missing card counts
    if (match.liveEvents && match.liveEvents.length > 0) {
      const hRed = match.liveEvents.filter((e) => e.type === 'red_card' && e.team === 'home').length;
      const aRed = match.liveEvents.filter((e) => e.type === 'red_card' && e.team === 'away').length;
      if (match.liveStats) {
        match.liveStats = {
          ...match.liveStats,
          homeRedCards: Math.max(match.liveStats.homeRedCards ?? 0, hRed),
          awayRedCards: Math.max(match.liveStats.awayRedCards ?? 0, aRed)
        };
      }
    }

    recalibrateMetricsFromRealStats(match);
    match.statsLoading = false;
    return match;
  }

  // 2. Fallback: ESPN enrichment if we have ESPN IDs
  const espnEventId =
    match.externalIds?.espnEventId || (match.id.startsWith('espn-') ? match.id.slice(5) : '');
  if (espnEventId || match.externalIds?.espnHomeTeamId || match.externalIds?.espnAwayTeamId) {
    const [espnDetails, homeRecs, awayRecs] = await Promise.all([
      espnEventId && (match.status === 'live' || match.status === 'finished')
        ? fetchEspnLiveStatsAndEvents(espnEventId)
        : Promise.resolve(null),
      !match.homeTeamStats.isReal && match.externalIds?.espnHomeTeamId
        ? fetchEspnTeamRecentMatches(match.externalIds.espnHomeTeamId, match.homeTeam)
        : Promise.resolve([]),
      !match.awayTeamStats.isReal && match.externalIds?.espnAwayTeamId
        ? fetchEspnTeamRecentMatches(match.externalIds.espnAwayTeamId, match.awayTeam)
        : Promise.resolve([])
    ]);

    if (homeRecs.length > 0) {
      match.homeTeamStats = buildTeamStatsFromRealMatches(match.homeTeam, homeRecs);
      match.isRealForm = true;
      match.statsSource = 'ESPN';
    }
    if (awayRecs.length > 0) {
      match.awayTeamStats = buildTeamStatsFromRealMatches(match.awayTeam, awayRecs);
      match.isRealForm = true;
      match.statsSource = 'ESPN';
    }
    if (espnDetails?.liveStats) {
      match.liveStats = espnDetails.liveStats;
    }
    if (espnDetails?.events && espnDetails.events.length > 0) {
      match.liveEvents = espnDetails.events;
      match.isRealEvents = true;
    }

    recalibrateMetricsFromRealStats(match);
  }

  match.statsLoading = false;
  return match;
}

/**
 * Batch-enriches live & top matches with real Flashscore live stats, events, form, and H2H.
 * Works across ALL sources (Fonbet, BetBoom, Flashscore, LiveScore, SofaScore, ESPN).
 */
export async function enrichMatchesBatch(
  matches: MatchAnalysis[],
  maxLiveStats: number = 12,
  maxFormAndH2H: number = 6
): Promise<void> {
  if (matches.length === 0) return;
  const now = Date.now();

  // First, apply cached real form/H2H/stats/events synchronously to ALL matches if available
  const liveCandidates: Array<{ match: MatchAnalysis; fsId: string; entry: FlashscoreIndexEntry }> = [];
  const formCandidates: Array<{ match: MatchAnalysis; fsId: string }> = [];

  // Resolve Flashscore IDs for all live matches + top upcoming matches in memory (fast index lookup)
  const fsIndex = await getFlashscoreIndex();
  const resolveFast = (match: MatchAnalysis): FlashscoreIndexEntry | null => {
    if (match.externalIds?.flashscoreId) {
      return {
        id: match.externalIds.flashscoreId,
        home: match.homeTeam,
        away: match.awayTeam,
        startTs: 0,
        ab: match.status === 'live' ? '2' : '1'
      };
    }
    if (match.id.startsWith('fs-')) {
      const id = match.id.slice(3);
      if (id && !id.includes('-')) {
        return { id, home: match.homeTeam, away: match.awayTeam, startTs: 0, ab: match.status === 'live' ? '2' : '1' };
      }
    }
    if (fsIndex.length === 0) return null;
    const targetTs = new Date(match.startTime).getTime() / 1000 || 0;
    let best: FlashscoreIndexEntry | null = null;
    let bestScore = 0;
    for (const e of fsIndex) {
      if (targetTs > 0 && e.startTs > 0 && Math.abs(targetTs - e.startTs) > 36 * 3600) continue;
      const hs = teamMatchScore(match.homeTeam, e.home);
      if (hs < 0.65) continue;
      const as = teamMatchScore(match.awayTeam, e.away);
      if (as < 0.65) continue;
      let sc = (hs + as) / 2;
      if (targetTs > 0 && e.startTs > 0 && Math.abs(targetTs - e.startTs) <= 3 * 3600) sc += 0.08;
      if (match.status === 'live' && e.ab === '2') sc += 0.05;
      if (sc > bestScore) {
        bestScore = sc;
        best = e;
      }
    }
    return best;
  };

  for (const m of matches) {
    const entry = resolveFast(m);
    if (!entry) continue;
    m.externalIds = { ...(m.externalIds || {}), flashscoreId: entry.id };
    if (entry.halfTimeScore && !m.halfTimeScore) {
      m.halfTimeScore = entry.halfTimeScore;
    }

    // Apply cached form & H2H immediately
    const cachedForm = h2hFormCache.get(`fs:${entry.id}`);
    if (cachedForm && now - cachedForm.time < H2H_FORM_TTL_MS && cachedForm.data) {
      if (cachedForm.data.homeTeamStats.isReal) m.homeTeamStats = cachedForm.data.homeTeamStats;
      if (cachedForm.data.awayTeamStats.isReal) m.awayTeamStats = cachedForm.data.awayTeamStats;
      if (cachedForm.data.h2h.isReal) m.h2h = cachedForm.data.h2h;
      m.isRealForm = Boolean(m.homeTeamStats.isReal || m.awayTeamStats.isReal);
      m.isRealH2H = Boolean(m.h2h.isReal);
      m.statsSource = cachedForm.data.source;
      recalibrateMetricsFromRealStats(m);
    } else if (!m.isRealForm && formCandidates.length < maxFormAndH2H) {
      formCandidates.push({ match: m, fsId: entry.id });
    }

    // Apply cached live stats & events
    if (m.status === 'live') {
      const cachedSt = fsLiveStatsCache.get(entry.id);
      if (cachedSt && now - cachedSt.time < FS_LIVE_STATS_TTL_MS && cachedSt.data) {
        m.liveStats = cachedSt.data;
      } else if (liveCandidates.length < maxLiveStats) {
        liveCandidates.push({ match: m, fsId: entry.id, entry });
      }
      const cachedEv = fsEventsCache.get(entry.id);
      if (cachedEv && now - cachedEv.time < FS_EVENTS_TTL_MS && cachedEv.data) {
        if (cachedEv.data.halfTimeScore) m.halfTimeScore = cachedEv.data.halfTimeScore;
        if (cachedEv.data.events.length > 0) {
          m.liveEvents = cachedEv.data.events;
          m.isRealEvents = true;
        }
        reconcileScoreAndHalfTime(m, cachedEv.data.currentScore, entry);
      } else {
        reconcileScoreAndHalfTime(m, undefined, entry);
      }
    }
  }

  // Fetch live stats + events for live candidates in parallel (keeps Live Radar accurate!)
  await Promise.all(
    liveCandidates.map(async ({ match, fsId, entry }) => {
      const [st, ev] = await Promise.all([
        fetchFlashscoreRealLiveStats(fsId),
        fetchFlashscoreRealEvents(fsId)
      ]);
      if (st) {
        match.liveStats = st;
      }
      if (ev) {
        if (ev.halfTimeScore) match.halfTimeScore = ev.halfTimeScore;
        if (ev.events.length > 0) {
          match.liveEvents = ev.events;
          match.isRealEvents = true;
        }
        reconcileScoreAndHalfTime(match, ev.currentScore, entry);
      }
    })
  );

  // Fetch real form + H2H for a small batch so initial list loads quickly
  await Promise.all(
    formCandidates.map(async ({ match, fsId }) => {
      const fh = await fetchFlashscoreRealFormAndH2H(fsId, match.homeTeam, match.awayTeam);
      if (fh) {
        if (fh.homeTeamStats.isReal) match.homeTeamStats = fh.homeTeamStats;
        if (fh.awayTeamStats.isReal) match.awayTeamStats = fh.awayTeamStats;
        if (fh.h2h.isReal) match.h2h = fh.h2h;
        match.isRealForm = Boolean(match.homeTeamStats.isReal || match.awayTeamStats.isReal);
        match.isRealH2H = Boolean(match.h2h.isReal);
        match.statsSource = fh.source;
        recalibrateMetricsFromRealStats(match);
      }
    })
  );
}
