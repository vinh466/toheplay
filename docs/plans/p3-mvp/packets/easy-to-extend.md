# Packet easy-to-extend: a weaker agent adds to it, cheaply

- **Milestone:** M8 of the [P3 plan](../plan.md). Takes in what was left of `game-frame`: `pnpm new-game`.
- **Tier:** T2. No change of the contract, no new dependency.
- **Worker:** the master builds the base; Sonnet and Haiku, later opencode, try it.
- **Asked:** the owner, 2027-01-01: "tôi muốn nền tảng có thể cho Agent yếu hơn (sonnet) có thẻ mở rộng, và Agent mạnh
  nên tham gia phatst triển source base và quyết định làm kiến trúc đủ vững r r giao lại Agent yếu hơn, tôi muốn tối ưu
  chi phí, việc nền tảng vững chắc nên được đầu tư để phần mở rộng đc rẻ nha" (I want a platform that weaker agents,
  Sonnet, can extend; strong agents should build the source base and decide the architecture until it is solid, and then
  hand over to weaker ones; I want to save cost, and a solid base is worth the investment, so that extending is cheap).

## Goal

Four things are added again and again: a game, an island, an enemy, a tower. Each can be given to Sonnet with one
sentence and comes back right, without a strong agent beside it.

## What the trials showed

Each worker had the repository and one paragraph, nothing else (2027-01-01, from commit 3ba3026).

| Task | Who | Outcome |
| --- | --- | --- |
| A small game, `memory` | Haiku | Played to its end, conformance 38 of 38, 212,000 tokens. `pnpm check` stayed red by a trap of ours, and it named the wrong cause |
| The same game | Sonnet | The same, and green; 150,000 tokens, 48 calls, 14 minutes. It edited the test that stood in the way, and said so |
| A plan for an enemy and a tower | Haiku | The right parts, 142,000 tokens; missed the card's worth, the charts, the save's guard, the known games and the scenes |
| The island 3.3 | Haiku | Not finished: 241,000 tokens, 103 calls, 50 minutes |
| The same island | Sonnet | Not finished: 203,000 tokens, 117 calls, 71 minutes; most of it went into waiting for the lab and into a quick look of its own making |

Again, each from its recipe, one sentence and nothing else. What they said was checked by hand, and held:

| Thing | Who | Tokens | Calls | Minutes | Outcome |
| --- | --- | --- | --- | --- | --- |
| The game (commit 89cbd2c) | Haiku | 129,000, before 212,000 | 64, before 89 | 11, before 25 | Green, conformance 44 of 44, no file outside its lane; the first time it was not green |
| The game | Sonnet | 84,000, before 150,000 | 30, before 48 | 6, before 14 | The same |
| The enemy Hopper, made up for the trial | Sonnet | 63,000 | 16 | 4 | Green, eight files, all in its lane; told apart by day and by night |
| The tower Ná, made up for the trial | Sonnet | 81,000 | 22 | 10 | Green, six files, all in its lane; three levels one can tell apart. It found that the row given to it was at odds with its own numbers |
| The island 3.3, first | Sonnet | 126,000, before 203,000 | 59, before 117 | 63, before 71; about 45 of them the lab's | Plays, no file outside its lane, and **not green**: three targets are still missed, and it said so itself. Before, it was not finished |

The first island by recipe was not brought home. Its quick look had called good what the whole measure then refused,
because it took "Khó" from the waves before and played too few games. Mended: the look finds "Khó" itself and marks what
is out, `pnpm check` names every new miss, and the recipe says when to stop. Then once more, from nothing, by another:

| Thing | Who | Tokens | Calls | Minutes | Outcome |
| --- | --- | --- | --- | --- | --- |
| The island 3.3 (commit 645219a) | Sonnet | 109,000 | 51 | 37 | In its lane. One miss, "poison: 0.90", where 0.90 is allowed: the lab held 0.9033 against 0.9, finer than it measures. With that mended the same files are green, the 592 slow tests too |

It also found that `pnpm lane` is a command of pnpm's own; ours is `pnpm check-lane` now. **Open, for a stronger agent:**
on 2.4 the good bot holds 18 percent more without poison than with it, so the poison of every new level has to make up
for that one `[A]`.

What stood in the way the first time was ours: games named by hand in six places, and a test that told of them one by one; a line that
the formatter wants broken and a test wants whole; a rule of the conformance suite that no document tells; twelve files
to copy; no recipe for anything; ideas without numbers in the spec, which a weak agent would fill by itself.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| E1 | In this order | First take the step away (derive it, generate it, let a type ask for it); then let a test say what is missing, all at once, with the command that mends it; write a recipe only for what is left. |
| E2 | A game | Named nowhere but in its folder. What cannot read the folder is written by `node scripts/games.ts --write`. What all games share of the build is one import. `pnpm new-game <id>` begins one that is soft to look at, saves, speaks both languages and is green. |
| E3 | An island | One command from a sketch to a level that only lacks its waves; a look of a minute while they take shape; one that finds the strengths, writes the records and the known games for that level alone. Two scenes of every island by themselves: untouched, and its last wave. |
| E4 | An enemy, a tower | Every list of kinds is asked for by its type or by a test over all kinds. No command of its own: `pnpm check` says what is missing, and where. `look <kind>` pictures it without a level, `models` lists the free monsters. |
| E5 | Recipes | `docs/guides/recipes/<thing>.md`, one page: what must be decided before, the steps, each with its command and what it says when it is right, when to stop and ask. `AGENTS.md` leads there first: whoever has a recipe reads nothing else. |
| E6 | Lanes | A recipe names the paths it may touch. A change of rules, kit, contract, scripts or another game's files is not the weak agent's: it stops and says what the base lacks. `pnpm check-lane <recipe> <name>` says what left it. |
| E7 | Ideas get numbers first | A recipe begins only from a row in the spec that says what the thing does, in numbers. The strong agent or the owner writes that row. |
| E8 | Who checks | Machines first. The strong agent reads the change once, and the pictures; what it finds twice becomes a test. |
| E9 | The look | The template brings colours, letters, motion and the ways between screens that the owner likes; pictures at four sizes come with the report. |

## Done when

- Sonnet, given one sentence for each of the four, delivers each green at the first hand-over, with pictures, and its
  report holds when it is checked.
- The same tasks cost fewer tokens than in the trials above; both figures go in the log.
- A fifth game, added and taken away again, changes no file outside its folder but what the script writes.

## Not in it

New content itself. Chapters 3 and 4 and the co-op wait: the owner plays the first two chapters first.
