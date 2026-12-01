// `tapframe doctor` (spec › CLI package › Commands): run the adapter's scan() and print each
// dependency as works on web, shimmed or blocking. Exit 1 if anything blocks, else 0. Scan only:
// a shimmed line shows its note (a Flutter shim's minimum Flutter/Dart, DECISIONS M2.4-h); whether
// the installed SDK meets it is checked by `tapframe build`.
import type { ModuleReport } from '@tapframe/core';
import { loadProjectConfig } from '../config.js';
import { EXIT, type ExitCode } from '../errors.js';
import type { Io, Logger } from '../logger.js';
import {
  defaultBuildAdapters,
  detectFramework,
  FRAMEWORK_NAMES,
  type BuildAdapters,
} from './build.js';

export type DoctorOptions = { projectDir: string; json?: boolean };

const LABELS: Record<ModuleReport['status'], string> = {
  web: 'works on web',
  shimmed: 'shimmed',
  blocking: 'blocking',
  ignored: 'ignored',
};

/** `log` carries messages; with --json it writes to stderr so stdout holds only the JSON. */
export async function runDoctor(
  opts: DoctorOptions,
  log: Logger,
  io: Io,
  adapters: BuildAdapters = defaultBuildAdapters(),
): Promise<ExitCode> {
  const { config } = await loadProjectConfig(opts.projectDir, log);
  const { adapter, framework } = await detectFramework(opts.projectDir, adapters);
  const modules = await adapter.scan(opts.projectDir, config);
  const blocking = modules.filter((m) => m.status === 'blocking').length;

  if (opts.json) {
    io.stdout.write(`${JSON.stringify({ framework, modules, blocking }, null, 2)}\n`);
    return blocking > 0 ? EXIT.doctorBlocking : EXIT.ok;
  }

  const name = FRAMEWORK_NAMES[framework];
  log.info(
    `${name} project: ${modules.length} ${modules.length === 1 ? 'dependency' : 'dependencies'}`,
  );
  const width = Math.max(0, ...modules.map((m) => LABELS[m.status].length));
  for (const m of modules) {
    const shim = m.shim ? ` (${m.shim})` : '';
    const note = m.note ? `: ${m.note}` : '';
    log.info(
      `  ${LABELS[m.status].padEnd(width)}  ${m.name}${shim}${m.status === 'web' ? '' : note}`,
    );
  }
  const count = (s: ModuleReport['status']) => modules.filter((m) => m.status === s).length;
  const summary = `${count('web')} work on web, ${count('shimmed')} shimmed, ${blocking} blocking`;
  if (blocking === 0) {
    log.success(`${summary}. Nothing blocks the web build.`);
    return EXIT.ok;
  }
  log.error(
    `${summary}: ${blocking === 1 ? 'this dependency blocks' : 'these dependencies block'} the web build.`,
    'Follow the note on each blocking line, then run tapframe doctor again.',
  );
  return EXIT.doctorBlocking;
}
