export const FORWARD_TEAM = '74';

export type MatchPushDepth = 'result' | 'score' | 'all';

type MatchScope =
  | { mode: 'forward' }
  | { mode: 'all' }
  | { mode: 'teams'; teamIds: string[] };

export type MatchPushSelection = MatchScope & {
  forwardDepth: MatchPushDepth;
  otherDepth: MatchPushDepth;
};

export const defaultMatchPushSelection: MatchPushSelection = {
  mode: 'forward',
  forwardDepth: 'score',
  otherDepth: 'score',
};

const ALL_MATCHES = 'matches:all';
const SELECTED_TEAMS = 'matches:teams';

function teamIds(values: string[]): string[] {
  return [...new Set(values.filter(id => /^[1-9]\d*$/.test(id)))];
}

function readDepth(topics: unknown[], group: 'forward' | 'other'): MatchPushDepth {
  const prefix = `matches:detail:${group}:`;
  if (topics.includes(prefix + 'result')) return 'result';
  if (topics.includes(prefix + 'all')) return 'all';
  return 'score';
}

export function readMatchPushSelection(topics: unknown): MatchPushSelection | null {
  if (!Array.isArray(topics)) return null;
  const depths = { forwardDepth: readDepth(topics, 'forward'), otherDepth: readDepth(topics, 'other') };
  if (topics.includes(ALL_MATCHES)) return { mode: 'all', ...depths };

  const ids = teamIds(topics.flatMap(topic => {
    const [, id] = typeof topic === 'string' ? /^team:([1-9]\d*)$/.exec(topic) ?? [] : [];
    return id ? [id] : [];
  }));
  if (ids.length === 1 && ids[0] === FORWARD_TEAM && !topics.includes(SELECTED_TEAMS)) {
    return { mode: 'forward', ...depths };
  }
  return ids.length ? { mode: 'teams', teamIds: ids, ...depths } : null;
}

export function matchPushSubscriptions(selection: MatchPushSelection): string[] {
  let scope: string[];
  if (selection.mode === 'all') {
    scope = [ALL_MATCHES];
  } else if (selection.mode === 'forward') {
    scope = [`team:${FORWARD_TEAM}`];
  } else {
    const ids = teamIds(selection.teamIds);
    if (!ids.length) return [];
    scope = [SELECTED_TEAMS, ...ids.map(id => `team:${id}`)];
  }
  return [...scope, `matches:detail:forward:${selection.forwardDepth}`, `matches:detail:other:${selection.otherDepth}`];
}
