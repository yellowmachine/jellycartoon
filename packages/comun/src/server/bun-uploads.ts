/**
 * Bun 1.3.14 mixed up the pieces of a body as big as an upload's: every file came out damaged,
 * without an error (measured 2026-12-22, #785; right from 1.4.0). The images have a later one; a
 * PC may not. For the servers that take uploads, the house's and Seilide's.
 */
export const BUN_NEEDED = '>=1.4.0';

export const bunKeepsUploads = Bun.semver.satisfies(Bun.version, BUN_NEEDED);
