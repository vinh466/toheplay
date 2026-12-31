// The last forms of towers and whom a tower aims at (content/forms.ts). What a form does is asked of its deeds and never
// of its name: whoever has a deed is tried here.
import { describe, expect, it } from 'vitest';
import { isState } from '../client/save.ts';
import { AIMS, type Aim, CALM, FORM_IDS, type FormId, formOf, type LastForm } from '../content/forms.ts';
import { ENEMIES, type EnemyKind, SELL_PERCENT, type ShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import {
  allowed,
  type Command,
  command,
  type Foe,
  fingerprint,
  type GameEvent,
  newGame,
  type State,
  sellValue,
  start,
  step,
} from '../rules/game.ts';
import { type Hex, hexKey, isInTheWay, lengthSquared, sameHex, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { placeOf } from '../rules/map.ts';
import type { MapOptions } from '../rules/options.ts';
import { createTrials } from '../rules/trial.ts';
import { LINE_IDS } from '../rules/worth.ts';
import { playBot, spots } from './bot.ts';
import { CROSSROADS, WITH_FORMS } from './known.ts';

const ALL: MapOptions = { forms: 3, each: 'any', aims: true, open: [] };
const LEVEL: Level = { ...CROSSROADS, options: ALL };
const { map: MAP } = LEVEL;
const FIRST = MAP.roads[0]?.cells ?? [];
const away = (a: Hex, b: Hex): number => lengthSquared(a.q - b.q, a.r - b.r);
/** Where towers may stand, those beside the middle of the first road before the others. */
const middle = FIRST[6] as Hex;
const SPOTS: readonly Hex[] = spots(MAP).sort((a, b) => away(a, middle) - away(b, middle));
const [spot, second, third, fourth] = SPOTS as [Hex, Hex, Hex, Hex];
const of = <Deed extends keyof LastForm>(deed: Deed): (LastForm & Required<Pick<LastForm, Deed>>) & { id: FormId } => {
  const id = FORM_IDS.find((one) => formOf(one)[deed] !== undefined);
  if (!id) throw new Error(`no form with ${deed}`);
  return { ...formOf(id), id } as (LastForm & Required<Pick<LastForm, Deed>>) & { id: FormId };
};
const at = (hex: Hex, player = 0) => ({ player, q: hex.q, r: hex.r });

const rich = (level = LEVEL, players = 1): State => {
  const state = newGame(level, players);
  state.gold = state.gold.map(() => 100_000);
  return state;
};
/** A tower of the highest level, of a form if one is named. */
function raise(state: State, hex: Hex, kind: TowerKind, form?: FormId, level = LEVEL): void {
  command(level, state, { type: 'build', ...at(hex), kind });
  for (let i = 1; i < TOWERS[kind].length; i++) command(level, state, { type: 'upgrade', ...at(hex) });
  if (form && !command(level, state, { type: 'form', ...at(hex), form })) throw new Error(`${form} was refused`);
}
const HEALTH = 1_000_000;
interface Standing {
  readonly kind?: EnemyKind;
  /** In cells along the first road. */
  readonly along: number;
  readonly health?: number;
}
/** A wave under way with these on the first road, and nobody else to come. */
function field(foes: readonly Standing[], towers: readonly (readonly [Hex, FormId | ShooterKind])[] = []): State {
  const state = rich();
  Object.assign(state, { phase: 'wave', wave: 1, step: 100_000 });
  state.foes = foes.map(({ kind = 'walker', along, health = HEALTH }, i) => ({
    ...{ id: i + 1, kind, road: 0, maxHealth: health, health, moved: 0, slow: 0 },
    distance: Math.round(along * UNIT),
  }));
  for (const [hex, what] of towers) {
    const form = FORM_IDS.find((id) => id === what);
    raise(state, hex, form ? formOf(form).of : (what as ShooterKind), form);
  }
  return state;
}
/** Steps until something of this kind happened, and what that step did. */
function until(state: State, type: GameEvent['type'], most = 400): GameEvent[] {
  for (let i = 0; i < most; i++) {
    const events = step(LEVEL, state);
    if (events.some((event) => event.type === type)) return events;
  }
  throw new Error(`no ${type}`);
}
type Hit = Extract<GameEvent, { type: 'hit' }>;
const hitsIn = (events: readonly GameEvent[]) => events.filter((event): event is Hit => event.type === 'hit');
/** Where along the first road the tower's cell is nearest to it. */
const nearest = (hex: Hex): number =>
  FIRST.reduce((best, cell, i) => (away(cell, hex) < away(FIRST[best] as Hex, hex) ? i : best), 0);
const HERE = nearest(spot);

describe('the forms', () => {
  it('are three for each tower that shoots, at one price each, and none for one that lights', () => {
    for (const kind of Object.keys(TOWERS) as TowerKind[]) {
      const its = FORM_IDS.map(formOf).filter((form) => form.of === kind);
      expect(its, kind).toHaveLength(kind === 'lamp' ? 0 : 3);
      expect(new Set(its.map(({ cost }) => cost)).size, `${kind}: what they cost`).toBeLessThanOrEqual(1);
    }
  });

  it('are whole numbers with at most two deeds, and say one thing only once', () => {
    const DEEDS = ['aim', 'targets', 'line', 'pierces', 'parts', 'isAround', 'fire', 'stops', 'brittle'] as const;
    const numbers = (value: unknown): number[] =>
      typeof value === 'number'
        ? [value]
        : typeof value === 'object' && value
          ? Object.values(value).flatMap(numbers)
          : [];
    for (const id of FORM_IDS) {
      const form = formOf(id);
      expect(numbers(form).every(Number.isSafeInteger), id).toBe(true);
      expect(DEEDS.filter((deed) => form[deed] !== undefined).length, id).toBeLessThanOrEqual(2);
      if (form.isAround) expect(form.splash, `${id}: what it reaches is what it strikes`).toBe(form.range);
      if (form.stops)
        expect(form.slow, `${id}: who stands still wears ice for as long`).toBeGreaterThanOrEqual(form.stops);
      if (form.brittle) expect(form.slow, id).toBeGreaterThan(0);
      if (form.line) expect(form.line, `${id}: as far as it aims at least`).toBeGreaterThanOrEqual(form.range);
      if (form.fire) expect(form.fire.lasts % form.fire.every, id).toBe(0);
    }
    for (const deed of DEEDS) expect(() => of(deed), deed).not.toThrow();
  });
});

describe('to take a form', () => {
  const form = (id: FormId, hex = spot, player = 0): Command => ({ type: 'form', ...at(hex, player), form: id });

  it('is for a tower of the highest level, one of its own, once, and for gold; selling gives back a part of all', () => {
    const state = rich();
    command(LEVEL, state, { type: 'build', ...at(spot), kind: 'arrow' });
    expect(allowed(LEVEL, state, form('rain')), 'at its first level').toBe(false);
    for (let i = 0; i < 2; i++) command(LEVEL, state, { type: 'upgrade', ...at(spot) });
    expect(allowed(LEVEL, state, form('oil')), "another tower's").toBe(false);
    expect(allowed(LEVEL, state, form('constructor' as FormId))).toBe(false);
    expect(allowed(LEVEL, state, form('rain', second)), 'where nothing stands').toBe(false);
    const { cost } = formOf('rain');
    expect(allowed(LEVEL, { ...state, gold: [cost - 1] }, form('rain'))).toBe(false);
    const [before = 0] = state.gold;
    const { towers } = state;
    expect(command(LEVEL, state, form('rain'))).toBe(true);
    expect(state.towers, 'another list, for whoever watches it').not.toBe(towers);
    expect(state.gold).toEqual([before - cost]);
    for (const id of ['rain', 'bolt'] as const) expect(allowed(LEVEL, state, form(id)), 'it is kept').toBe(false);
    expect(allowed(LEVEL, state, { type: 'upgrade', ...at(spot) })).toBe(false);
    const spent = TOWERS.arrow.reduce((sum, level) => sum + level.cost, 0) + cost;
    const [tower] = state.towers;
    expect(tower).toMatchObject({ kind: 'arrow', level: 2, form: 'rain', spent });
    expect(tower && sellValue(tower)).toBe(Math.floor((spent * SELL_PERCENT) / 100));
  });

  it('is once for each player where the map says so, until that tower is sold', () => {
    const once: Level = { ...LEVEL, options: { ...ALL, each: 'once' } };
    for (const level of [once, LEVEL]) {
      const state = rich(level, 2);
      for (const hex of [spot, second]) raise(state, hex, 'frost', undefined, level);
      command(level, state, { type: 'build', ...at(third, 1), kind: 'frost' });
      for (let i = 0; i < 2; i++) command(level, state, { type: 'upgrade', ...at(third, 1) });
      expect(command(level, state, form('storm'))).toBe(true);
      expect(allowed(level, state, form('storm', second))).toBe(level === LEVEL);
      expect(allowed(level, state, form('freeze', second))).toBe(true);
      expect(allowed(level, state, form('storm', third, 0)), "another's tower").toBe(false);
      expect(allowed(level, state, form('storm', third, 1)), 'each has their own').toBe(true);
      command(level, state, { type: 'sell', ...at(spot) });
      expect(allowed(level, state, form('storm', second))).toBe(true);
    }
  });

  it('is of the first two where the map has two, and not to be had where it has none', () => {
    const its = FORM_IDS.filter((id) => formOf(id).of === 'cannon');
    for (const [forms, open] of [
      [3, its],
      [2, its.slice(0, 2)],
      [0, []],
    ] as const) {
      const level: Level = { ...LEVEL, options: { ...ALL, forms } };
      const state = rich(level);
      raise(state, spot, 'cannon', undefined, level);
      expect(its.filter((id) => allowed(level, state, form(id)))).toEqual(open);
    }
    const state = rich(CROSSROADS);
    raise(state, spot, 'cannon', undefined, CROSSROADS);
    for (const id of its) expect(allowed(CROSSROADS, state, form(id))).toBe(false);
  });
});

describe('whom a tower aims at', () => {
  const aim = (to: Aim, hex = spot): Command => ({ type: 'aim', ...at(hex), aim: to });
  /** Behind one another: the last of the line, the strong one, the one beside the tower, and the first. */
  const LINE = [
    { along: HERE - 2 },
    { along: HERE - 1, health: 2 * HEALTH },
    { along: HERE + 0.5 },
    { along: HERE + 4 },
  ];
  const targetOf = (state: State) => {
    until(state, 'shot');
    return state.shots[0]?.target;
  };

  it('is what its player says, and who is nearest to the keep if nobody said anything', () => {
    const said: Readonly<Record<Aim, number>> = { last: 1, strongest: 2, tower: 3, keep: 4 };
    const quiet = field(LINE, [[spot, 'arrow']]);
    expect(targetOf(quiet)).toBe(said.keep);
    expect(quiet.towers[0]).not.toHaveProperty('aim');
    for (const to of AIMS) {
      const state = field(LINE, [[spot, 'arrow']]);
      const isOther = to !== 'keep';
      expect(command(LEVEL, state, aim(to)), 'what it does already is no order').toBe(isOther);
      expect(allowed(LEVEL, state, aim(to))).toBe(false);
      expect(targetOf(state), to).toBe(said[to]);
    }
  });

  it('is the strongest for a form that says so, until its player says otherwise', () => {
    const { id } = of('aim');
    const state = field(LINE, [[spot, id]]);
    expect(allowed(LEVEL, state, aim('strongest'))).toBe(false);
    expect(targetOf(state)).toBe(2);
    const other = field(LINE, [[spot, id]]);
    expect(command(LEVEL, other, aim('keep'))).toBe(true);
    expect(targetOf(other)).toBe(4);
  });

  it('goes for frost among those it does not hold yet', () => {
    const state = field(LINE, [[spot, 'frost']]);
    command(LEVEL, state, aim('last'));
    for (const foe of state.foes.slice(0, 2)) foe.slow = 1000;
    expect(targetOf(state)).toBe(3);
  });

  it('is nothing to ask of a lamp, of one that strikes all about it, or where the map does not allow it', () => {
    const level: Level = { ...LEVEL, towers: ['lamp', 'frost', 'arrow'] };
    const state = rich(level);
    raise(state, spot, 'lamp', undefined, level);
    raise(state, second, of('isAround').of, of('isAround').id, level);
    for (const hex of [spot, second]) expect(allowed(level, state, aim('last', hex))).toBe(false);
    for (const options of [undefined, { ...ALL, aims: false }]) {
      const { options: _options, ...bare } = LEVEL;
      const other: Level = options ? { ...bare, options } : bare;
      const own = rich(other);
      raise(own, spot, 'arrow', undefined, other);
      expect(allowed(other, own, aim('last'))).toBe(false);
    }
    const own = rich();
    raise(own, spot, 'arrow');
    expect(allowed(LEVEL, own, aim('constructor' as Aim))).toBe(false);
  });
});

describe('a form that', () => {
  it('takes several shoots at so many different ones, and once at one who is alone', () => {
    const { id, targets, damage } = of('targets');
    const line = Array.from({ length: targets + 2 }, (_, i) => ({ along: HERE - 1 + i / 3 }));
    const state = field(line, [[spot, id]]);
    expect(until(state, 'shot').filter(({ type }) => type === 'shot')).toEqual([
      { type: 'shot', kind: formOf(id).of, from: { q: spot.q, r: spot.r }, form: id },
    ]);
    // Those nearest to the keep.
    expect(state.shots.map(({ target }) => target)).toEqual([5, 4, 3].slice(0, targets));
    until(state, 'hit');
    expect(state.foes.map(({ health }) => HEALTH - health)).toEqual([0, 0, damage, damage, damage]);
    const alone = field([{ along: HERE }], [[spot, id]]);
    until(alone, 'shot');
    expect(alone.shots).toHaveLength(1);
  });

  it('shoots through a line strikes all in its way and nobody else', () => {
    const { id, line, splash } = of('line');
    const all = Array.from({ length: 40 }, (_, i) => ({ along: i / 4 }));
    const state = field(all, [[spot, id]]);
    until(state, 'shot');
    const [shot] = state.shots;
    const events = until(state, 'landed');
    const from = { q: spot.q * UNIT, r: spot.r * UNIT };
    const inTheWay = state.foes.filter((foe) => isInTheWay(placeOf(MAP, foe), from, shot?.at as Hex, line, splash));
    expect(hitsIn(events).map((hit) => hit.id)).toEqual(inTheWay.map((foe) => foe.id));
    expect(inTheWay.length).toBeGreaterThan(1);
    expect(inTheWay.length).toBeLessThan(state.foes.length / 2);
    expect(
      inTheWay.some(({ id }) => id === shot?.target),
      'the one it was aimed at among them',
    ).toBe(true);
  });

  it('goes through armour strikes with all it has', () => {
    const { id, damage } = of('pierces');
    const state = field([{ along: HERE, kind: 'shell' }], [[spot, id]]);
    const [hit] = hitsIn(until(state, 'hit'));
    expect(hit).toMatchObject({ took: damage, isBlunted: false, form: id });
    expect(ENEMIES.shell.armour).toBeGreaterThan(0);
  });

  it('comes down in parts does so along the road, and not before the gate', () => {
    const { id, parts } = of('parts');
    const landings = (along: number) => {
      const state = field(
        [{ along }],
        [[along < 1 ? (SPOTS.find((hex) => nearest(hex) === 0 && away(hex, FIRST[0] as Hex) === 1) as Hex) : spot, id]],
      );
      until(state, 'shot');
      const places = state.shots.map((shot) => shot.at);
      const landed = until(state, 'landed').filter((event) => event.type === 'landed');
      expect(landed.map((event) => event.at)).toEqual(places);
      return places;
    };
    const places = landings(HERE);
    expect(places).toHaveLength(parts.count);
    const state = field([{ along: HERE }]);
    const [foe] = state.foes as [Foe];
    // It was aimed a step after the one it is meant for set out.
    const distance = foe.distance + ENEMIES.walker.speed;
    const half = (parts.count - 1) / 2;
    expect(places).toEqual(
      places.map((_, i) => placeOf(MAP, { road: 0, distance: distance + (i - half) * parts.apart })),
    );
    expect(landings(0).length).toBeLessThan(parts.count);
  });

  it('strikes all about it takes everybody in its reach at once, whoever that is, and nobody beyond', () => {
    const { id, range, damage } = of('isAround');
    const all = Array.from({ length: 40 }, (_, i) => ({ along: i / 4 }));
    const state = field(all, [[spot, id]]);
    const hits = hitsIn(until(state, 'hit'));
    const inReach = state.foes.filter(
      (foe) => lengthSquared(placeOf(MAP, foe).q - spot.q * UNIT, placeOf(MAP, foe).r - spot.r * UNIT) <= range * range,
    );
    expect(hits.map((hit) => hit.id)).toEqual(inReach.map((foe) => foe.id));
    expect(hits.every(({ took }) => took === damage)).toBe(true);
    expect(inReach.length).toBeGreaterThan(8);
  });
});

describe('a fire', () => {
  const { id, fire, splash, flight, wait } = of('fire');

  it('burns for the first time some steps after its shot came down, and for the last when its time is over', () => {
    // One that never leaves it, in armour: held where it stands.
    const state = field([{ along: HERE, kind: 'shell' }], [[spot, id]]);
    const [foe] = state.foes as [Foe];
    foe.still = 100_000;
    until(state, 'landed');
    const landed = state.step - 1;
    expect(state.fires).toEqual([
      ...[{ kind: 'cannon', form: id, player: 0, from: { q: spot.q, r: spot.r }, at: placeOf(MAP, foe) }].map(
        (one) => ({
          ...one,
          fired: landed - flight,
          until: landed + fire.lasts,
        }),
      ),
    ]);
    // No other shot follows: the tower goes, and the fire stays.
    command(LEVEL, state, { type: 'sell', ...at(spot) });
    state.shots = [];
    const burns: number[] = [];
    for (let i = 0; i < fire.lasts + 50; i++) {
      const now = state.step;
      for (const hit of hitsIn(step(LEVEL, state))) {
        burns.push(now - landed);
        expect(hit).toMatchObject({ took: fire.damage, isFire: true, form: id, kind: 'cannon', isBlunted: false });
      }
      expect(state.fires !== undefined, `${now - landed}`).toBe(now - landed < fire.lasts);
    }
    expect(burns).toEqual(Array.from({ length: fire.lasts / fire.every }, (_, i) => (i + 1) * fire.every));
    expect(state).not.toHaveProperty('fires');
  });

  it('burns whoever walks into it, before the shots of that step fall', () => {
    const state = field([{ along: HERE - 1 }, { along: HERE }, { along: HERE + 3 }]);
    const place = placeOf(MAP, { road: 0, distance: HERE * UNIT });
    const own = { kind: 'cannon', player: 0, from: { q: spot.q, r: spot.r } } as const;
    state.fires = [{ ...own, form: id, at: place, fired: state.step, until: state.step + fire.lasts }];
    state.shots = [
      { ...own, level: 0, target: 2, at: place, fired: state.step, lands: state.step + fire.every },
      { ...own, level: 0, target: 2, at: place, fired: state.step, lands: state.step + fire.lasts },
    ];
    const events = Array.from({ length: fire.every + 1 }, () => step(LEVEL, state)).at(-1) ?? [];
    const near = state.foes.filter((foe) => {
      const { q, r } = placeOf(MAP, foe);
      return lengthSquared(q - place.q, r - place.r) <= splash * splash;
    });
    expect(
      hitsIn(events)
        .filter(({ isFire }) => isFire)
        .map((hit) => hit.id),
    ).toEqual(near.map((foe) => foe.id));
    expect(near.length).toBe(2);
    const types = events.map((event) => (event.type === 'hit' && event.isFire ? 'burns' : event.type));
    expect(types.lastIndexOf('burns')).toBeLessThan(types.indexOf('landed'));
  });

  it('pays its player for who falls in it, is in the tally of its tower, and goes out with the wave', () => {
    const state = field([{ along: HERE, health: formOf(id).damage + 1 }], [[spot, id]]);
    const [foe] = state.foes as [Foe];
    foe.still = 100_000;
    const [before = 0] = state.gold;
    until(state, 'landed');
    expect(foe.health).toBe(1);
    const events = until(state, 'kill');
    expect(hitsIn(events)).toMatchObject([{ isFire: true, isFall: true, took: 1 }]);
    expect(state.gold).toEqual([before + ENEMIES.walker.gold + (LEVEL.waves[0]?.reward ?? 0)]);
    expect(state.tally?.towers[hexKey(spot)]).toMatchObject({ all: formOf(id).damage + 1, felled: 1 });
    expect(state.phase).toBe('ready');
    expect(state).not.toHaveProperty('fires');
    expect(wait).toBeGreaterThan(0);
  });

  it('is no work of a tower that was built where the one that left it was sold', () => {
    const state = field([{ along: HERE }], [[spot, id]]);
    const [foe] = state.foes as [Foe];
    foe.still = 100_000;
    until(state, 'landed');
    command(LEVEL, state, { type: 'sell', ...at(spot) });
    state.shots = [];
    raise(state, spot, 'arrow');
    // It never shoots, so all that is told of it would be the fire's.
    for (const tower of state.towers) tower.cooldown = 100_000;
    const { health } = foe;
    for (let i = 0; i < fire.lasts; i++) step(LEVEL, state);
    expect(foe.health).toBeLessThan(health);
    expect(state.tally?.towers[hexKey(spot)]).toMatchObject({ wave: 0, all: 0 });
  });
});

describe('who is stopped', () => {
  const { id, stops, slow } = of('stops');
  /** How far each step takes one of a kind after this frost struck it once. */
  const walk = (kind: EnemyKind, steps: number) => {
    const state = field([{ along: HERE, kind }], [[spot, id]]);
    until(state, 'hit');
    state.towers = [];
    state.shots = [];
    const [foe] = state.foes as [Foe];
    const move = () => {
      step(LEVEL, state);
      return foe.moved;
    };
    return { state, foe, moves: Array.from({ length: steps }, move) };
  };

  it('stands still for so many steps, walks slowly while there is ice left, and then as before', () => {
    const { speed } = ENEMIES.walker;
    const { foe, moves, state } = walk('walker', stops + CALM + 5);
    expect(moves.slice(0, stops).every((moved) => moved === 0)).toBe(true);
    expect(moves.slice(stops, slow).every((moved) => moved === speed >> 1)).toBe(true);
    expect(moves.slice(slow).every((moved) => moved === speed)).toBe(true);
    expect(foe).not.toHaveProperty('still');
    // A step at half speed is one half step, and one of standing still is two.
    expect(state.tally?.waves[0]?.players[0]?.held).toBe(slow + stops);
  });

  it('stands for a part of that if frost holds it for a part, and not at all if not at all', () => {
    const { hold } = ENEMIES.mother;
    expect(hold).toBe(50);
    expect(walk('mother', stops).moves.filter((moved) => moved === 0)).toHaveLength(Math.floor((stops * hold) / 100));
    expect(walk('runner', stops).moves.filter((moved) => moved === 0)).toHaveLength(0);
    expect(walk('runner', 0).foe).not.toHaveProperty('still');
  });

  it('cannot be stopped again before it has walked for a while', () => {
    const state = field(
      [{ along: HERE - 1 }],
      [
        [spot, id],
        [second, id],
      ],
    );
    const [foe] = state.foes as [Foe];
    const stands: number[] = [];
    for (let i = 0; i < 300 && state.foes.length > 0; i++) {
      step(LEVEL, state);
      if (foe.moved === 0) stands.push(i);
    }
    const breaks = stands.flatMap((at, i) =>
      i > 0 && at !== (stands[i - 1] ?? 0) + 1 ? [at - (stands[i - 1] ?? 0)] : [],
    );
    expect(breaks.length, 'it was stopped twice at least').toBeGreaterThan(0);
    for (const gap of breaks) expect(gap).toBeGreaterThan(CALM);
  });
});

describe('ice that is brittle', () => {
  const { id, brittle, slow } = of('brittle');
  const inIce = (more: Partial<Foe>, what: FormId | ShooterKind) => {
    const state = field([{ along: HERE }], [[spot, what]]);
    Object.assign(state.foes[0] as Foe, more);
    const [hit] = hitsIn(until(state, 'hit'));
    return hit as Hit;
  };

  it('makes every blow harder, on top of what breaks ice, and is over with the ice', () => {
    for (const kind of ['arrow', 'cannon', 'frost'] as const) {
      const { damage, onIce } = TOWERS[kind][2] as { damage: number; onIce: number };
      const iced = Math.floor((damage * onIce) / 100);
      const { took, added, brokeIce } = inIce({ slow: 1000, brittle }, kind);
      expect(took, kind).toBe(Math.floor((iced * (100 + brittle)) / 100));
      expect([added, brokeIce], 'what it adds is told as what ice adds').toEqual([took - damage, true]);
      expect(inIce({ slow: 1000 }, kind).took).toBe(iced);
    }
    const state = field([{ along: HERE }], [[spot, id]]);
    until(state, 'hit');
    state.towers = [];
    const [foe] = state.foes as [Foe];
    expect(foe).toMatchObject({ slow, brittle });
    for (let i = 0; i < slow; i++) {
      expect(foe.brittle).toBe(brittle);
      step(LEVEL, state);
    }
    expect(foe.slow).toBe(0);
    expect(foe).not.toHaveProperty('brittle');
  });

  it('stays theirs who made it so, and what it adds is told of that tower', () => {
    const state = field(
      [{ along: HERE }],
      [
        [spot, id],
        [second, 'frost'],
      ],
    );
    const [foe] = state.foes as [Foe];
    foe.still = 100_000;
    const works = () => Object.entries(state.tally?.towers ?? {}).map(([key, { added = 0 }]) => [key, added] as const);
    for (let i = 0; i < 200; i++) step(LEVEL, state);
    const [own, other] = [
      works().find(([key]) => key === hexKey(spot)),
      works().find(([key]) => key === hexKey(second)),
    ];
    expect(own?.[1]).toBeGreaterThan(0);
    expect(other?.[1], 'plain ice adds nothing to these').toBe(0);
    expect(foe.brittle).toBe(brittle);
  });

  it('is not for those whom frost cannot hold', () => {
    const state = field([{ along: HERE, kind: 'runner' }], [[spot, id]]);
    until(state, 'hit');
    expect(state.foes[0]).not.toHaveProperty('brittle');
  });
});

describe('a whole game with all forms and aims', () => {
  const plan: Parameters<typeof playBot> = [WITH_FORMS, ['arrow', 'cannon', 'frost'], 9, { forms: true }];
  const { log, state: last } = playBot(...plan);

  it('has every form and aim in it, fire, brittle ice and some who stand still; and each step of it reads from a save', () => {
    expect(last.towers.flatMap(({ form }) => form ?? []).sort()).toEqual([...FORM_IDS].sort());
    const aims = log.flatMap(([, order]) => (order.type === 'aim' ? [order.aim] : []));
    expect(new Set(aims).size).toBe(AIMS.length);
    let state = start(WITH_FORMS, {});
    let next = 0;
    const seen = { fires: 0, still: 0, brittle: 0 };
    while (state.phase !== 'won' && state.phase !== 'lost') {
      for (let order = log[next]; order?.[0] === state.step; order = log[next]) {
        command(WITH_FORMS, state, order[1]);
        next += 1;
      }
      step(WITH_FORMS, state);
      seen.fires += state.fires?.length ?? 0;
      seen.still += state.foes.filter(({ still = 0 }) => still > CALM).length;
      seen.brittle += state.foes.filter((foe) => foe.brittle).length;
      if (state.step % 3 !== 0) continue;
      const kept: unknown = JSON.parse(JSON.stringify(state));
      if (!isState(kept, WITH_FORMS)) expect.fail(`step ${state.step} does not read: ${JSON.stringify(state)}`);
      state = kept;
    }
    for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(100);
    expect(fingerprint(state)).toBe(fingerprint(last));
  });

  it('is the game it would be without them while nobody takes any', () => {
    const { options: _options, ...bare } = WITH_FORMS;
    const quiet = playBot(WITH_FORMS, ['arrow', 'cannon', 'frost'], 9).state;
    const { options, ...rest } = quiet;
    expect(options).toEqual({ forms: 3, each: 'once', aims: true });
    expect(rest).toEqual(playBot(bare, ['arrow', 'cannon', 'frost'], 9).state);
  });
});

describe('a save', () => {
  /** In the thick of it: something burns, somebody stands still, and somebody's ice is brittle. */
  const thick = (): State => {
    const state = field(
      Array.from({ length: 12 }, (_, i) => ({ along: HERE - 3 + i / 3 })),
      [
        [spot, of('fire').id],
        [second, of('brittle').id],
        [third, of('stops').id],
        [fourth, 'arrow'],
      ],
    );
    for (let i = 0; i < 400; i++) {
      step(LEVEL, state);
      if (state.fires && state.shots.some(({ form }) => form) && state.foes.some((foe) => foe.still && foe.brittle))
        return state;
    }
    throw new Error('not thick enough');
  };

  it('has no form, aim, fire, stop or brittle ice that these rules do not make', () => {
    const state = JSON.parse(JSON.stringify(thick())) as State;
    expect(isState(state, LEVEL)).toBe(true);
    const { towers, foes, shots, fires = [] } = state;
    const first = <T>(all: readonly T[], change: object): T[] =>
      all.map((one, i) => (i === 0 ? { ...one, ...change } : one));
    const held = foes.find((foe) => foe.still && foe.brittle) as Foe;
    const shot = shots.find(({ form }) => form) as State['shots'][number];
    const [fire] = fires;
    for (const [what, wrong] of Object.entries({
      'a form nobody knows': { towers: first(towers, { form: 'constructor' }) },
      "another tower's form": { towers: first(towers, { form: 'rain' }) },
      'a form before the last level': { towers: first(towers, { level: 1 }) },
      'an empty form': { towers: first(towers, { form: null }) },
      'an aim nobody knows': { towers: first(towers, { aim: 'gold' }) },
      "a shot of another tower's form": { shots: [{ ...shot, form: shot.kind === 'frost' ? 'rain' : 'storm' }] },
      'a shot of a form before the last level': { shots: [{ ...shot, level: 0 }] },
      'no fire at all': { fires: [] },
      'what is no list': { fires: null },
      'a fire of a form that has none': { fires: [{ ...fire, form: 'great' }] },
      'a fire of another tower': { fires: [{ ...fire, kind: 'arrow' }] },
      'a fire that burns too long': { fires: [{ ...fire, until: state.step + (of('fire').fire.lasts ?? 0) }] },
      'a fire that has burnt out': { fires: [{ ...fire, until: state.step - 1 }] },
      "somebody else's fire": { fires: [{ ...fire, player: 1 }] },
      'a fire nowhere': { fires: [{ ...fire, at: { q: 0.5, r: 0 } }] },
      'one who stands too long': { foes: [{ ...held, still: of('stops').stops + CALM + 1 }] },
      'one who stands for no time': { foes: [{ ...held, still: 0 }] },
      'one who is stopped though nothing holds it': { foes: [{ ...held, kind: 'runner' }] },
      'ice more brittle than any': { foes: [{ ...held, brittle: of('brittle').brittle + 1 }] },
      'brittle without ice': { foes: [{ ...held, slow: 0 }] },
    }))
      expect(isState({ ...state, ...wrong }, LEVEL), what).toBe(false);
  });

  it('is of a game with these forms, as many as the map says, and with aims only where it has them', () => {
    const state = JSON.parse(JSON.stringify(thick())) as State;
    const as = (options: MapOptions) => {
      const { open: _open, ...own } = options;
      return isState({ ...state, options: own }, { ...LEVEL, options });
    };
    expect(as(ALL)).toBe(true);
    expect(as({ ...ALL, each: 'once' })).toBe(true);
    expect(as({ ...ALL, forms: 0 })).toBe(false);
    const twice = { ...state, towers: [...state.towers, { ...state.towers[0], ...(SPOTS[5] as Hex) }] };
    expect(isState(twice, LEVEL)).toBe(true);
    const once: Level = { ...LEVEL, options: { ...ALL, each: 'once' } };
    expect(isState({ ...twice, options: { ...state.options, each: 'once' } }, once)).toBe(false);
    const aimed = { ...state, towers: state.towers.map((tower) => ({ ...tower, aim: 'last' })) };
    expect(isState(aimed, LEVEL)).toBe(true);
    const blind: Level = { ...LEVEL, options: { ...ALL, aims: false } };
    expect(isState({ ...aimed, options: { ...state.options, aims: false } }, blind)).toBe(false);
  });
});

describe('the card', () => {
  it('has for each form a row in which it is worth more than the tower it was', () => {
    const { worthOf } = createTrials(LEVEL);
    // Beside others, for some of it is for them.
    const state = rich();
    for (const [i, kind] of (['arrow', 'cannon'] as const).entries()) raise(state, SPOTS[i + 1] as Hex, kind);
    for (const id of FORM_IDS) {
      const { of: kind } = formOf(id);
      const [now, then] = [worthOf(state, spot, kind, 2), worthOf(state, spot, kind, 2, id)];
      expect(
        LINE_IDS.some((line) => then[line] > now[line]),
        id,
      ).toBe(true);
    }
  });

  it('tells no lies: what a row promises of one large enemy is what the same tower takes from it in the game', () => {
    const { worthOf } = createTrials(LEVEL);
    const health = 1_000_000;
    for (const id of FORM_IDS) {
      for (const hex of [spot, second]) {
        const level: Level = {
          ...LEVEL,
          strength: 10_000,
          waves: [{ groups: [{ enemy: 'brute', count: 1, gap: 1, after: 0, gate: 0 }], health, reward: 0 }],
        };
        const state = rich(level);
        raise(state, hex, formOf(id).of, id, level);
        const told = createTrials(level).worthOf(state, hex, formOf(id).of, 2, id).large;
        command(level, state, { type: 'wave', player: 0 });
        let foe: Foe | undefined;
        while (state.phase === 'wave') {
          step(level, state);
          foe = state.foes[0] ?? foe;
        }
        const full = foe?.maxHealth ?? 0;
        const does = full - (foe?.health ?? 0);
        expect(does, `${id} on ${hexKey(hex)}`).toBeGreaterThan(0);
        // The trial begins a little before the reach and not at the gate: a blow or two may fall otherwise.
        const { damage, fire } = formOf(id);
        const blow = 2 * (damage + (fire ? (fire.damage * fire.lasts) / fire.every : 0));
        expect(Math.abs(told * full - does), `${id} on ${hexKey(hex)}`).toBeLessThanOrEqual(blow);
      }
    }
    expect(worthOf(rich(), spot, 'arrow', 2, 'rain')).toEqual(worthOf(rich(), spot, 'arrow', 2, 'rain'));
    expect(sameHex(spot, second)).toBe(false);
  });
});
