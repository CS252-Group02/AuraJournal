import { DEFAULT_MOOD_LEVEL } from './musicCatalog.js';

// Weighted multi-word phrases and single words (accented Vietnamese, unaccented Vietnamese, and English).
// Positive values represent happier tone; negative values represent sadder tone.
const PHRASE_SCORES = [
  // Strong negative
  ['tuyệt vọng', -2.4], ['tuyet vong', -2.4], ['đau lòng', -2.4], ['dau long', -2.4],
  ['vỡ vụn', -2.4], ['vo vun', -2.4], ['bế tắc', -2.2], ['be tac', -2.2],
  ['suy sụp', -2.4], ['suy sup', -2.4], ['muốn khóc', -2.1], ['muon khoc', -2.1],
  ['rất buồn', -2.2], ['rat buon', -2.2], ['quá buồn', -2.2], ['qua buon', -2.2],
  ['cô đơn', -1.8], ['co don', -1.8], ['nặng lòng', -1.9], ['nang long', -1.9],
  ['kiệt sức', -1.9], ['kiet suc', -1.9], ['đau khổ', -2.3], ['dau kho', -2.3],
  ['fall apart', -2.2], ['fell apart', -2.2], ['heart broken', -2.4], ['gave up', -1.8],
  ['broken down', -2.0], ['so sad', -2.2], ['so lonely', -2.2], ['burnt out', -1.8],
  ['burned out', -1.8], ['feel empty', -2.0], ['felt empty', -2.0],

  // Mild negative
  ['mệt mỏi', -1.2], ['met moi', -1.2], ['áp lực', -1.2], ['ap luc', -1.2],
  ['lo lắng', -1.1], ['lo lang', -1.1], ['chán nản', -1.3], ['chan nan', -1.3],
  ['thất vọng', -1.5], ['that vong', -1.5], ['căng thẳng', -1.1], ['cang thang', -1.1],
  ['khó khăn', -0.9], ['kho khan', -0.9], ['buồn bã', -1.5], ['buon ba', -1.5],
  ['hơi buồn', -1.1], ['hoi buon', -1.1], ['tổn thương', -1.7], ['ton thuong', -1.7],
  ['bất an', -1.2], ['bat an', -1.2], ['tiếc nuối', -1.0], ['tiec nuoi', -1.0],
  ['hard day', -1.2], ['bad day', -1.4], ['rough day', -1.2], ['long day', -0.8],
  ['let down', -1.3], ['stressed out', -1.3], ['feel down', -1.2], ['felt down', -1.2],

  // Mild positive
  ['nhẹ nhõm', 1.3], ['nhe nhom', 1.3], ['biết ơn', 1.4], ['biet on', 1.4],
  ['ấm lòng', 1.4], ['am long', 1.4], ['bình yên', 1.1], ['binh yen', 1.1],
  ['yên bình', 1.1], ['yen binh', 1.1], ['thư giãn', 1.0], ['thu gian', 1.0],
  ['thoải mái', 1.0], ['thoai mai', 1.0], ['may mắn', 1.2], ['may man', 1.2],
  ['dễ chịu', 1.0], ['de chiu', 1.0], ['hy vọng', 1.1], ['hy vong', 1.1],
  ['tích cực', 1.2], ['tich cuc', 1.2], ['ổn hơn', 1.0], ['on hon', 1.0],
  ['khá hơn', 1.0], ['kha hon', 1.0], ['tốt hơn', 1.0], ['tot hon', 1.0],
  ['good day', 1.4], ['great day', 2.0], ['best day', 2.4], ['feel better', 1.2],
  ['felt better', 1.2], ['so grateful', 1.8], ['looking forward', 1.2],

  // Strong positive
  ['hạnh phúc', 2.2], ['hanh phuc', 2.2], ['rất vui', 2.2], ['rat vui', 2.2],
  ['vui vẻ', 1.7], ['vui ve', 1.7], ['tuyệt vời', 2.3], ['tuyet voi', 2.3],
  ['hào hứng', 2.0], ['hao hung', 2.0], ['phấn khởi', 2.0], ['phan khoi', 2.0],
  ['tự hào', 1.9], ['tu hao', 1.9], ['thành công', 1.9], ['thanh cong', 1.9],
  ['cười rất nhiều', 2.1], ['cuoi rat nhieu', 2.1], ['tràn đầy năng lượng', 2.2],
  ['so happy', 2.2], ['really happy', 2.2], ['very happy', 2.2], ['super happy', 2.4],
  ['so excited', 2.2], ['so proud', 2.1], ['made my day', 2.1], ['had a blast', 2.2],
];

const WORD_SCORES = new Map([
  // Strong negative
  ['khóc', -2.0], ['khoc', -2.0], ['tệ', -1.8], ['te', -1.4], ['chết', -2.2],
  ['heartbroken', -2.4], ['devastated', -2.4], ['hopeless', -2.3], ['miserable', -2.2],
  ['crying', -2.0], ['cried', -2.0], ['depressed', -2.3], ['empty', -1.6], ['grief', -2.2],
  ['terrible', -2.0], ['awful', -2.0], ['horrible', -2.0], ['despair', -2.4],

  // Mild negative
  ['buồn', -1.5], ['buon', -1.5], ['mệt', -1.0], ['met', -0.9], ['chán', -1.2], ['chan', -1.1],
  ['đau', -1.4], ['dau', -1.3], ['khổ', -1.6], ['kho', -1.0], ['sợ', -1.2], ['lo', -0.8],
  ['căng', -0.9], ['áp', -0.5], ['thua', -1.3], ['hỏng', -1.1], ['mất', -1.0],
  ['nản', -1.3], ['nan', -1.2], ['bực', -1.1], ['tức', -1.2], ['giận', -1.2],
  ['sad', -1.6], ['lonely', -1.8], ['tired', -1.0], ['exhausted', -1.6], ['stressed', -1.2],
  ['anxious', -1.3], ['worried', -1.1], ['disappointed', -1.5], ['upset', -1.4],
  ['frustrated', -1.2], ['angry', -1.3], ['hurt', -1.5], ['down', -0.9], ['heavy', -0.9],
  ['drained', -1.3], ['overwhelmed', -1.5], ['stuck', -1.0], ['regret', -1.2],
  ['miss', -0.7], ['missed', -0.7], ['failed', -1.4], ['lost', -1.1],

  // Mild positive
  ['ổn', 0.6], ['on', 0.3], ['khỏe', 0.8], ['khoe', 0.7], ['yên', 0.7], ['ấm', 0.9],
  ['ngon', 0.9], ['đẹp', 0.9], ['dep', 0.8], ['thích', 1.1], ['thich', 1.0],
  ['cười', 1.2], ['cuoi', 1.0], ['thương', 1.1], ['thuong', 1.0], ['yêu', 1.4], ['yeu', 1.2],
  ['tốt', 0.9], ['tot', 0.8], ['hay', 0.7], ['mừng', 1.5], ['mung', 1.4],
  ['calm', 0.8], ['peaceful', 1.1], ['relaxed', 1.0], ['relieved', 1.3], ['grateful', 1.5],
  ['thankful', 1.4], ['warm', 0.8], ['good', 0.9], ['nice', 0.8], ['better', 0.9],
  ['hopeful', 1.2], ['gentle', 0.7], ['cozy', 1.0], ['content', 1.0], ['kind', 0.9],
  ['smile', 1.2], ['smiled', 1.2], ['laugh', 1.3], ['laughed', 1.3], ['enjoy', 1.1],
  ['enjoyed', 1.1], ['fun', 1.3], ['sweet', 0.9], ['lucky', 1.2],

  // Strong positive
  ['vui', 1.5], ['tuyệt', 1.9], ['tuyet', 1.6], ['sướng', 1.8], ['suong', 1.6],
  ['yêu', 1.5], ['đỉnh', 1.7], ['xuất', 0.8], ['xuat', 0.6], ['thắng', 1.7], ['thang', 1.3],
  ['happy', 1.7], ['joy', 1.9], ['joyful', 2.0], ['excited', 1.9], ['amazing', 2.0],
  ['wonderful', 2.0], ['fantastic', 2.1], ['awesome', 1.9], ['proud', 1.8],
  ['thrilled', 2.1], ['ecstatic', 2.4], ['delighted', 2.0], ['brilliant', 1.8],
  ['celebrate', 1.8], ['celebrated', 1.8], ['love', 1.6], ['loved', 1.6], ['great', 1.4],
  ['blessed', 1.6], ['bright', 1.0], ['perfect', 1.7], ['yay', 1.9], ['hooray', 2.0],
]);

const NEGATION_TOKENS = new Set([
  'không', 'khong', 'ko', 'k', 'chẳng', 'chang', 'chả', 'cha', 'đừng', 'dung',
  'chưa', 'chua', 'hết', 'het', 'bớt', 'bot',
  'not', 'no', 'never', 'neither', 'hardly', 'barely', 'without', 'stopped',
  "don't", 'dont', "didn't", 'didnt', "isn't", 'isnt', "wasn't", 'wasnt',
  "aren't", 'arent', "weren't", 'werent', "can't", 'cant', "won't", 'wont',
]);

const NEGATION_PHRASES = ['không còn', 'khong con', 'no longer', 'stop being', 'stopped being'];

const INTENSIFIERS = new Map([
  ['rất', 1.45], ['rat', 1.45], ['quá', 1.45], ['qua', 1.45], ['cực', 1.5], ['cuc', 1.5],
  ['lắm', 1.35], ['lam', 1.3], ['siêu', 1.45], ['sieu', 1.45], ['nhất', 1.35], ['nhat', 1.3],
  ['very', 1.45], ['so', 1.35], ['really', 1.4], ['extremely', 1.6], ['super', 1.5],
  ['deeply', 1.5], ['truly', 1.35], ['incredibly', 1.55], ['totally', 1.35],
]);

const CLAUSE_BREAK_RE = /[,.;:!?\n—–]+|\b(?:nhưng|nhung|tuy nhiên|tuy nhien|nhờ|nho|but|however|though|although|yet)\b/gi;

// Score boundaries mapping continuous sentiment score to mood levels 1..5.
const THRESHOLDS = [-2.2, -0.75, 0.75, 2.2];

function scoreToLevel(score) {
  if (score <= THRESHOLDS[0]) return 1;
  if (score <= THRESHOLDS[1]) return 2;
  if (score < THRESHOLDS[2]) return 3;
  if (score < THRESHOLDS[3]) return 4;
  return 5;
}

export function resolveStableMoodLevel(previousLevel, score, { hysteresis = 0.25 } = {}) {
  const numericScore = Number(score);
  if (!Number.isFinite(numericScore)) return previousLevel || DEFAULT_MOOD_LEVEL;
  const candidate = scoreToLevel(numericScore);
  const prev = Number.isInteger(previousLevel) && previousLevel >= 1 && previousLevel <= 5
    ? previousLevel
    : null;
  if (prev === null || prev === candidate) return candidate;

  // Keep the previous level if score is still inside the hysteresis band around the crossed boundary.
  if (candidate > prev) {
    const boundary = THRESHOLDS[prev - 1];
    if (numericScore < boundary + hysteresis) return prev;
  } else {
    const boundary = THRESHOLDS[prev - 2];
    if (numericScore > boundary - hysteresis) return prev;
  }
  return candidate;
}

function normalizeClause(clause) {
  return clause
    .toLowerCase()
    .replace(/[“”"'()[\]{}*_~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNegatedPrefix(prefix) {
  if (!prefix) return false;
  for (const phrase of NEGATION_PHRASES) {
    const idx = prefix.lastIndexOf(phrase);
    if (idx !== -1 && prefix.slice(idx).split(/\s+/).length <= 4) return true;
  }
  const tokens = prefix.split(/\s+/).filter(Boolean).slice(-3);
  return tokens.some((tok) => NEGATION_TOKENS.has(tok));
}

function intensifierBefore(prefix) {
  if (!prefix) return 1;
  const tokens = prefix.split(/\s+/).filter(Boolean).slice(-2);
  let mult = 1;
  for (const tok of tokens) {
    const weight = INTENSIFIERS.get(tok);
    if (weight && weight > mult) mult = weight;
  }
  return mult;
}

export function analyzeLocalMood(text, { minWords = 1 } = {}) {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) {
    return { level: DEFAULT_MOOD_LEVEL, score: 0, confidence: 0, wordCount: 0 };
  }
  const wordCount = raw.split(/\s+/).filter(Boolean).length;
  if (wordCount < minWords) {
    return { level: DEFAULT_MOOD_LEVEL, score: 0, confidence: 0, wordCount };
  }

  const clauses = raw.split(CLAUSE_BREAK_RE);
  let totalScore = 0;
  let matchCount = 0;

  for (let clauseIdx = 0; clauseIdx < clauses.length; clauseIdx += 1) {
    const clause = normalizeClause(clauses[clauseIdx]);
    if (!clause) continue;

    // Slight recency emphasis for the concluding clause in multi-clause entries.
    const clauseWeight = clauses.length > 1 && clauseIdx === clauses.length - 1 ? 1.2 : 1;

    // 1. Match multi-word phrases first and mask matched spans so words are not double-counted.
    let remainder = ` ${clause} `;
    for (const [phrase, baseScore] of PHRASE_SCORES) {
      const needle = ` ${phrase} `;
      let searchFrom = 0;
      while (true) {
        const idx = remainder.indexOf(needle, searchFrom);
        if (idx === -1) break;
        const prefix = remainder.slice(0, idx).trim();
        const negated = isNegatedPrefix(prefix);
        const mult = intensifierBefore(prefix);
        const adjusted = negated ? -baseScore * 0.75 : baseScore * mult;
        totalScore += adjusted * clauseWeight;
        matchCount += 1;
        remainder = `${remainder.slice(0, idx)} ${' '.repeat(phrase.length)} ${remainder.slice(idx + needle.length)}`;
        searchFrom = idx + phrase.length + 2;
      }
    }

    // 2. Match remaining individual tokens.
    const tokens = remainder.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      const baseScore = WORD_SCORES.get(token);
      if (baseScore === undefined) continue;
      const prefix = tokens.slice(Math.max(0, i - 3), i).join(' ');
      const negated = isNegatedPrefix(prefix);
      const mult = intensifierBefore(prefix);
      const adjusted = negated ? -baseScore * 0.75 : baseScore * mult;
      totalScore += adjusted * clauseWeight;
      matchCount += 1;
    }
  }

  // Softly compress very long entries so score stays interpretable around [-4, +4].
  const normalizedScore = matchCount > 0 ? totalScore / Math.sqrt(Math.max(1, matchCount / 2)) : 0;
  const roundedScore = Math.round(normalizedScore * 100) / 100;
  const level = scoreToLevel(roundedScore);
  const confidence = matchCount === 0 ? 0 : Math.min(1, matchCount / 4);

  return { level, score: roundedScore, confidence, wordCount };
}
