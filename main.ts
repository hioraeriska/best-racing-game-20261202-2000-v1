// main.ts — the hand-in program for Ember Ridge Grand Prix.
// Copies game/ and screenshots/ into the grader's output directory and
// writes /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Node 22, standard library only. It never deletes the output directory
// itself (the grader mounts it; removing it would fail the run).

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The dossier caps this bounty grades under: 160 KiB of source text, at
// most 4 screenshots of 256 KiB each, game/ within 993 entries / 48 MiB.
const dossier = buildDossier(repoRoot, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
writeFileSync(join(outDir, 'dossier.json'), dossier);
