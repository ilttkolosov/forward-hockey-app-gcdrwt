import assert from 'node:assert/strict';
import {
  defaultMatchPushSelection,
  matchPushSubscriptions,
  readMatchPushSelection,
} from '../services/matchPushPreferences.ts';

assert.deepEqual(readMatchPushSelection(['team:74']), defaultMatchPushSelection);
assert.deepEqual(readMatchPushSelection(['matches:all']), {
  mode: 'all', forwardDepth: 'score', otherDepth: 'score',
});

const mixed = { mode: 'all', forwardDepth: 'all', otherDepth: 'result' };
assert.deepEqual(matchPushSubscriptions(mixed), [
  'matches:all', 'matches:detail:forward:all', 'matches:detail:other:result',
]);
assert.deepEqual(readMatchPushSelection(matchPushSubscriptions(mixed)), mixed);

const selected = { mode: 'teams', teamIds: ['74', '1658'], forwardDepth: 'result', otherDepth: 'all' };
assert.deepEqual(readMatchPushSelection(matchPushSubscriptions(selected)), selected);
assert.deepEqual(readMatchPushSelection(matchPushSubscriptions({ ...selected, teamIds: ['74'] })), {
  ...selected, teamIds: ['74'],
});
assert.deepEqual(matchPushSubscriptions({ ...selected, teamIds: [] }), []);
assert.equal(readMatchPushSelection(['matches:detail:other:all']), null);
console.log('Match PUSH scope and per-team detail checks passed.');
