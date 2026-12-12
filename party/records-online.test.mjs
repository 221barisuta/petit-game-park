/* きろく(統計)の index.html 内 selftest を headless Node で直接実行する回帰テスト。
   オンライン対戦の勝敗記録(onlineMatchOutcome / recordOnlineMatch)と二重計上防止を含む。
   依存パッケージ不要: node party/records-online.test.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'index.html'), 'utf8');
const extract = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`extract failed: ${start} .. ${end}`);
  return html.slice(a, b);
};

// localStorage のメモリ版 (index.html の store/getInt と同じ挙動)
const mem = new Map();
const localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); },
};
const storeSrc = extract('const store={', 'function vib(');

let pass = 0, fail = 0;
const makeTest = label => ({
  ck(name, cond) {
    cond ? pass++ : fail++;
    console.log((cond ? 'ok   ' : 'FAIL ') + label + ':' + name);
  },
  done() { return { pass, fail }; },
});

const statsSrc = extract('function isoWeekKey(', 'function skinLevelFor(');
const testSrc = extract('function runStatsTests(){', 'SELFTESTS.push(runStatsTests);');
const api = new Function('localStorage', 'makeTest',
  storeSrc + statsSrc + testSrc + '\nreturn {runStatsTests};')(localStorage, makeTest);
api.runStatsTests();

// きろく画面の対象一覧に、記録しているゲームが漏れていないこと
const listSrc = extract('const REC_SCORE_GAMES=', 'function setupRecords(');
const lists = new Function(listSrc + '\nreturn {REC_SCORE_GAMES,REC_VS_GAMES};')();
const ck = makeTest('records-list').ck;
for (const id of ['connect4', 'dots', 'hasami']) ck('vs-has-' + id, lists.REC_VS_GAMES.includes(id));
for (const id of ['wordle', 'sudoku', 'mines']) ck('score-has-' + id, lists.REC_SCORE_GAMES.includes(id));

// makeOnlineNet が state 受信時に recordOnlineMatch を呼んでいること
ck('net-hooks-record', /recordOnlineMatch\(gameId,state\.code,state\.seat,m\)/.test(extract('function makeOnlineNet(', 'const GomokuNet=')));

console.log(`\n[records online] pass=${pass} fail=${fail}`);
if (fail) process.exit(1);
