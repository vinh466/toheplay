// Runs in a worker_threads Worker: plays the dice fixture and posts the final state back.
import { parentPort, workerData } from 'node:worker_threads';
import { type DiceMove, play } from './dice.ts';

const { seed, moves } = workerData as { seed: number; moves: DiceMove[] };
parentPort?.postMessage(play(seed, moves));
