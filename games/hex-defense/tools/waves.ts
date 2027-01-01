// In which wave the lives of a weak player at "Dễ" go: node tools/waves.ts [--stop 7] [--only <id>,<id>]. With `--stop`
// nothing is built from that wave on, as by a child who has lost nothing so far. Then the last wave shows whether it
// comes as a fright: where it takes more than half of all that is lost, and no boss leads it, the waves before it do not
// tell of it. The lab (balance.ts) says how often a level is held, not when it hurts.
import { parseArgs } from 'node:util';
import { playerOf } from '../bots/player.ts';
import { HEALTH } from '../content/grades.ts';
import { LEVELS } from '../content/levels.ts';
import { type Command, command, start, step } from '../rules/game.ts';

const GAMES = 40;
const { values } = parseArgs({ options: { stop: { type: 'string', default: '99' }, only: { type: 'string' } } });
const only = values.only?.split(',');
const asked = LEVELS.filter(({ id }) => !only || only.includes(id));
if (asked.length === 0) throw new Error(`no level ${values.only}`);

console.log('| Level | Won | Lost | In each wave | The last one |\n| --- | --- | --- | --- | --- |');
for (const level of asked) {
  const play = playerOf(level);
  const grade = { id: 'easy', percent: level.grades?.easy ?? HEALTH.easy } as const;
  const lost = level.waves.map(() => 0);
  let won = 0;
  for (let seed = 1; seed <= GAMES; seed++) {
    const orders: { at: number; order: Command }[] = [];
    play('weak', seed, { grade, tape: ({ step: at }, order) => orders.push({ at, order }) });
    const state = start(level, { grade: grade.id }, 1, false);
    while (state.phase !== 'won' && state.phase !== 'lost') {
      for (let next = orders[0]; next?.at === state.step; next = orders[0]) {
        orders.shift();
        if (state.wave < Number(values.stop)) command(level, state, next.order);
      }
      if (state.phase === 'ready') command(level, state, { type: 'wave', player: 0 });
      const before = state.lives;
      step(level, state);
      lost[state.wave - 1] = (lost[state.wave - 1] as number) + before - state.lives;
    }
    if (state.phase === 'won') won++;
  }
  const all = lost.reduce((sum, each) => sum + each, 0);
  const mean = (lives: number) => (lives / GAMES).toFixed(1);
  const last = Math.round((100 * (lost.at(-1) ?? 0)) / Math.max(1, all));
  const cells = [level.id, `${Math.round((100 * won) / GAMES)} %`, mean(all), lost.map(mean).join(' '), `${last} %`];
  console.log(`| ${cells.join(' | ')} |`);
}
