#!/usr/bin/env node
// tohe-game-sw <dist>: writes the default service worker into a built game (packet K5c, O4). The step itself is
// src/build-worker.ts, compiled into dist/ by the SDK's build.
import { main } from '../dist/build-worker.js';

process.exitCode = main(process.argv.slice(2));
