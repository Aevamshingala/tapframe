// The adapter interface (spec › CLI package › Adapter interface). Types only, shared by the CLI
// and the adapters. `build` arrives with M1.10, so adapters can be used for doctor before then.
import type { Config } from '@tapframe/schema';

export type AdapterId = 'expo' | 'react-native' | 'flutter';

export type ModuleReport = {
  /** Package name. */
  name: string;
  status: 'web' | 'shimmed' | 'blocking' | 'ignored';
  /** Shim id. */
  shim?: string;
  note?: string;
};

/** What adapters log through (the CLI's logger satisfies it). */
export type AdapterLogger = {
  info(text: string): void;
  warn(text: string): void;
  debug(text: string): void;
};

export type BuildContext = {
  /** Real project (read only). */
  projectDir: string;
  /** Temp copy (writable). */
  workDir: string;
  config: Config;
  buildId: string;
  log: AdapterLogger;
};

export type BuildOutput = {
  /** Folder containing index.html built for basePath /app/. */
  webDir: string;
  statusBar?: { style: 'dark-content' | 'light-content'; background: string };
};

/**
 * How `tapframe record` starts the framework's own web dev server (M3.2). The CLI spawns it in the
 * project and puts its recording proxy in front. The server must listen on 127.0.0.1:`port` only.
 */
export type DevServerCommand = {
  /** A command on the PATH (`npx`, `flutter`) or an absolute path to an executable. */
  command: string;
  args: string[];
  /** Added to the CLI's environment. */
  env?: Record<string, string>;
};

export interface Adapter {
  id: AdapterId;
  /** `tapframe record` (M3.2). Optional: a framework without it can't be recorded. */
  devServer?(projectDir: string, opts: { port: number }): DevServerCommand;
  detect(projectDir: string): Promise<boolean>;
  /** The project's own toolchain: its installed `expo` decides the Node range (S1-node). */
  checkToolchain(projectDir: string): Promise<{ ok: boolean; message?: string }>;
  readAppInfo(projectDir: string): Promise<{ name: string; id: string; version: string }>;
  /** `config` supplies `shims.<pkg>.mode: 'noop'` (scan rule 4). */
  scan(projectDir: string, config?: Config): Promise<ModuleReport[]>;
  build(ctx: BuildContext): Promise<BuildOutput>;
}
