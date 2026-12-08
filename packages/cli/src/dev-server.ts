// `tapframe record` (M3.2): runs the framework's dev server (the adapter's DevServerCommand), waits
// until it answers, and stops it with everything it started. On Windows `npx` and `flutter` are
// .cmd/.bat files, which Node only runs through a shell; their arguments come from the adapters
// (fixed words and a port), never from user input, and are checked before a shell sees them.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { request } from 'node:http';
import { createServer } from 'node:net';
import type { DevServerCommand } from '@tapframe/core';

/** Last lines of the dev server's output kept for an error message. */
const KEEP_LINES = 40;
/** Characters a shell treats as plain text, so a shell-run argument can't do anything else. */
const SHELL_SAFE = /^[A-Za-z0-9_.:/=@+-]+$/;

export type DevServer = {
  pid: number | undefined;
  /** Resolves with the exit code when the process ends (null when killed by a signal). */
  exited: Promise<number | null>;
  /** The last lines of its output. */
  lastLines(): string[];
  /** Stops the process and its children. Safe to call twice. */
  stop(): Promise<void>;
};

/** Whether `command` must run through a shell (Windows .cmd/.bat on the PATH). */
export function needsShell(command: string, platform = process.platform): boolean {
  return platform === 'win32' && !/\.exe$/i.test(command);
}

/** Refuses arguments a shell could interpret (they are adapter constants, so this never fires). */
export function assertShellSafe(cmd: DevServerCommand): void {
  for (const part of [cmd.command, ...cmd.args]) {
    if (!SHELL_SAFE.test(part)) {
      throw new Error(`Refusing to run the dev server through a shell: unsafe argument '${part}'.`);
    }
  }
}

export function spawnDevServer(
  cmd: DevServerCommand,
  cwd: string,
  onLine: (line: string) => void = () => undefined,
): DevServer {
  const shell = needsShell(cmd.command);
  if (shell) assertShellSafe(cmd);
  const child: ChildProcess = spawn(cmd.command, cmd.args, {
    cwd,
    env: { ...process.env, ...cmd.env },
    // stdin stays open: `flutter run` quits when its input ends.
    stdio: ['pipe', 'pipe', 'pipe'],
    shell,
    windowsHide: true,
    // Its own process group on POSIX, so stop() reaches the whole tree.
    detached: process.platform !== 'win32',
  });
  const lines: string[] = [];
  const take = (stream: NodeJS.ReadableStream | null) => {
    let pending = '';
    stream?.on('data', (chunk: Buffer) => {
      const parts = (pending + chunk.toString()).split(/\r?\n/);
      pending = parts.pop() ?? '';
      for (const line of parts) {
        lines.push(line);
        if (lines.length > KEEP_LINES) lines.shift();
        onLine(line);
      }
    });
  };
  take(child.stdout);
  take(child.stderr);
  child.stdin?.on('error', () => undefined);
  const exited = new Promise<number | null>((done) => {
    child.once('exit', (code) => done(code));
    child.once('error', (error) => {
      lines.push(String(error.message));
      done(127);
    });
  });
  let stopped: Promise<void> | undefined;
  return {
    pid: child.pid,
    exited,
    lastLines: () => [...lines],
    stop: () =>
      (stopped ??= (async () => {
        if (child.exitCode !== null || child.pid === undefined) return;
        killTree(child.pid);
        // Wait for the exit, but never hang on a process that ignores the signal.
        const timeout = new Promise((done) => setTimeout(done, 5000).unref());
        await Promise.race([exited, timeout]);
        if (child.exitCode === null && process.platform !== 'win32') {
          try {
            process.kill(-child.pid, 'SIGKILL');
          } catch {
            // already gone
          }
        }
      })()),
  };
}

/** Ends a process and its children: taskkill /T on Windows, the process group elsewhere. */
export function killTree(pid: number): void {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
}

/** A free port on 127.0.0.1 for the dev server. */
export function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => done(port));
    });
  });
}

/** One GET; resolves true when anything answers with an HTTP status. */
function answers(port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((done) => {
    const req = request(
      { host: '127.0.0.1', port, path: '/', method: 'GET', timeout: timeoutMs },
      (res) => {
        res.resume();
        done(true);
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => done(false));
    req.end();
  });
}

/**
 * Waits until 127.0.0.1:`port` answers HTTP. Resolves `ready`, or `exited` if the process ended
 * first, or `timeout` (also once `signal` aborts).
 */
export async function waitForDevServer(
  port: number,
  exited: Promise<number | null>,
  opts: { timeoutMs: number; intervalMs?: number; signal?: AbortSignal },
): Promise<{ kind: 'ready' } | { kind: 'exited'; code: number | null } | { kind: 'timeout' }> {
  let exit: { code: number | null } | undefined;
  void exited.then((code) => (exit = { code }));
  const deadline = Date.now() + opts.timeoutMs;
  for (;;) {
    if (exit) return { kind: 'exited', code: exit.code };
    if (await answers(port, 2000)) return { kind: 'ready' };
    if (exit) return { kind: 'exited', code: (exit as { code: number | null }).code };
    if (Date.now() >= deadline || opts.signal?.aborted) return { kind: 'timeout' };
    await new Promise((done) => setTimeout(done, opts.intervalMs ?? 500));
  }
}
