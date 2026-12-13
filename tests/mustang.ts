import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const jar = join(import.meta.dirname, '..', 'vendor', 'Mustang-CLI-2.26.0.jar');

/**
 * Whether Mustang (the ZUGFeRD reference validator, with veraPDF) can be used: Java is installed
 * and `npm run rules` fetched the jar. Only a missing Java skips the tests; one that fails to start
 * is an error worth seeing.
 */
export const MUSTANG = existsSync(jar) && (spawnSync('java', ['-version']).error as NodeJS.ErrnoException | undefined)?.code !== 'ENOENT';

/** Mustang's XML report on a PDF. Throws with Java's own message when it could not run. */
export function mustangReport(pdf: Uint8Array): string {
  const dir = mkdtempSync(join(tmpdir(), 'fx-'));
  const file = join(dir, 'invoice.pdf');
  writeFileSync(file, pdf);
  // A small, bounded heap: test files run in parallel, and by default every JVM
  // reserves 1/64 of the machine's memory at start and may grow to a quarter of it.
  const heap = ['-Xms32m', '-Xmx768m', '-XX:+UseSerialGC', `-XX:ErrorFile=${join(dir, 'hs_err.log')}`];
  const r = spawnSync('java', [...heap, '-jar', jar, '--action', 'validate', '--source', file, '--no-notices'], { encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
  if (!r.stdout?.includes('<validation'))
    throw new Error(`Mustang did not run (exit ${r.status}): ${r.error?.message ?? (r.stderr || r.stdout).slice(0, 600)}`);
  return r.stdout;
}
