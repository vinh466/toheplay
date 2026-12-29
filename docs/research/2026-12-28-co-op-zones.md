---
id: RES-2026-12-28-co-op-zones
title: Co-op by zones for the tower defense
status: closed
date: 2026-12-28
sources:
  - docs/research/2026-12-28-tower-defense.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# Co-op by zones for the tower defense

- **Depth:** R3: a throwaway trial with bots, not in this repository.

For REQ-GAMES-019. The owner's idea, 2026-12-28, in chat: "là về coop thì tôi ý tưởng sẽ là dạng có thể chia map ra các zone,
mỗi zone sẽ có 2 nguồn vào, và chảy về nơi chính, mỗi người sẽ có kinh tế và xây tower riêng cho zone của mình" (co-op by
dividing the map into zones; each zone has two sources that flow to the main place; each player has their own economy and builds
towers for their own zone).

**Short answer:** the idea works, and hexagons suit it. Two rules must join it, or a team is only as strong as its weakest
player: a common ring around the keep, and a few guest towers in a friend's zone.

## What other games do

Read as search summaries on 2026-12-28; the wiki and the shops refuse automated reading, so check a point before leaning on it.

- **[Bloons TD 6](https://www.bloonswiki.com/Co-op_(BTD6))** divides a map into sections, one for each player; with three players the
  fourth section is open to all. The host may change the split. Lives are shared; the cash from pops is divided evenly and
  can be given. When a player leaves, their section opens to all, or their towers go to the others (the pages differ).
- **[Ringfall TD](https://store.steampowered.com/app/5516180/)**: each player holds one side of a ring. What gets through runs into the next
  player's lane, and what completes the ring hits the castle in the middle.
- **[Legion TD 2](https://gameplay.tips/guides/4670-legion-td-2.html)** (read; a guide of 2019): a lane and money for each player; the fighters
  left alive move to the king "to defend against allied leaks".

All three give each player a place of their own **and** a way to catch what a friend lets through. None found keeps the
players fully apart.

## The map: one zone, turned about the keep

- Turning a hexagon map by 60° is exact in whole numbers. So one zone is drawn once, as text, and turned by 180° for two players
  or 120° for three. Every zone is the same, so the map is fair by construction.
- The trial's zone: 7 columns, two gates at the top, two roads that join halfway and run to the keep; 72 cells of its own.
  Around the keep lies a common ring, two cells deep, with 12 free cells for three players.
- **On a phone** the map of three is 22 columns wide: shown whole, a cell is 19 px. So each player sees their own zone, turned so
  the keep is at the bottom, exactly like the game alone, and visits a friend's by a tap `[A]`.
- The same zone with one player is a map for playing alone, with two gates.

## The trial

The real rules of Thủ Thành in a scratch folder, with several roads, zones and players. Each zone gets the whole wave of the
game alone, its enemies taking the two gates in turn. Bots of three strengths: **good** wins alone; **fair** loses alone at wave
8; **weak** loses alone at wave 6. "Away" builds nothing. A cell says the lives left, or the wave where the team lost.

| Rules | good + good | good + fair | good + away | 2 good + fair | 2 good + weak | 2 good + away |
| --- | --- | --- | --- | --- | --- | --- |
| Zones apart, 20 lives | won, 14 | lost, 8 | lost, 2 | lost, 7 | lost, 6 | lost, 2 |
| 20 lives for each player | won, 34 | lost, 9 | lost, 3 | lost, 10 | lost, 8 | lost, 4 |
| and the common ring | won, 31 | lost, 8 | lost, 3 | won, 39 | won, 12 | lost, 4 |
| and gifts of gold | won, 31 | lost, 8 | lost, 3 | lost, 8 | lost, 8 | lost, 4 |
| ring, 3 guest towers, the gates of who is away closed | won, 31 | won, 10 | won, 13 | won, 30 | won, 17 | won, 47 |

- **Fully apart is not co-op:** the team loses at the wave where its weakest player would have lost alone.
- **Guest towers help most**, above all for two players.
- **Gifts did not help:** the weaker bot spends them on badly placed towers. A person may listen to advice; a bot does not.
- **One good with one weak player still loses**, at wave 8 instead of 6. That is acceptable `[A]`: help carries a friend further, not
  all the way.
- **Bots are not people.** These numbers compare rules; they do not set the balance.

**The cost:** a game of three took 116 commands in 6.3 minutes, 6 kB as text; its state was at most 11 kB with 79 enemies; playing it
again from its commands takes under 0.2 s here. This supports the plan of the first note: our server orders the commands and
every phone computes the same game.

## Proposal `[A]`

| Point | Proposal |
| --- | --- |
| Zones | One for each player, the same shape, two gates each, all roads to one keep |
| Money | Each their own: from their own towers' kills, and the wave's reward for all |
| The ring around the keep | Anyone builds there, with their own money |
| Guest towers | Up to 3 of mine in each friend's zone; they stay mine |
| Lives | Shared, 20 for each player |
| Gifts of gold | Not at first |
| Who starts a wave | All say ready; speed is the slowest one asked for |
| Someone drops | Their gates close after the wave, their towers go on shooting; they come back into the same zone |
| A tower's owner | The colour of its base and flag, with a sign besides colour |

## What it changes

- **In the rules:** a map with several roads, a road for each enemy, "furthest along" counted from the keep, a zone for each cell,
  and who may build where. Commands and towers already name their player, and each player already has their gold.
- **First without a network:** the map of one zone with two gates can come to the game alone (`td-content`), so roads that join
  are proven before any room exists.
- **The room** (who holds the connection, invites, coming back) stays an ADR of its own before M10.

## Not known

Whether it is fun, how long a person waits for a friend, the frame rate with three zones on a phone, and play over a real
network.

## Conclusion

Closed 2026-12-28. The owner accepted the plan, "kế hoạch #45 tốt" (the plan in #45 is good): zones, the common ring and up to 3 guest
towers ([Q-033](../questions.md#q-033-by-which-rules-do-two-or-three-hold-the-keep-together)). Next are the roads in the rules, alone first,
then an ADR on rooms.
