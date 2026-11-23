// Terminal output (spec › Tech stack: picocolors + a tiny spinner). Results go to stdout,
// warnings and errors to stderr. Colour only on a TTY, and never with NO_COLOR.
import pc from 'picocolors';

const { createColors } = pc;

export type Stream = {
  write(text: string): unknown;
  isTTY?: boolean;
};

export type Io = {
  cwd: string;
  stdout: Stream;
  stderr: Stream;
  env: Record<string, string | undefined>;
};

export type Spinner = {
  /** Replaces the spinner line with a success line. */
  succeed(text?: string): void;
  /** Replaces the spinner line with an error line. */
  fail(text?: string): void;
  /** Removes the spinner line. */
  stop(): void;
};

export type Logger = {
  info(text: string): void;
  success(text: string): void;
  warn(text: string): void;
  /** An error with its fix and one line per detail (spec rule 8). */
  error(text: string, fix?: string, details?: readonly string[]): void;
  /** Only with --verbose. */
  debug(text: string): void;
  spinner(text: string): Spinner;
  readonly verbose: boolean;
};

const FRAMES = ['|', '/', '-', '\\'];
export const SPINNER_INTERVAL_MS = 100;

export function colorEnabled(stream: Stream, env: Io['env']): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '0') return true;
  return stream.isTTY === true && env.TERM !== 'dumb';
}

export function createLogger(io: Io, opts: { verbose?: boolean } = {}): Logger {
  const out = createColors(colorEnabled(io.stdout, io.env));
  const err = createColors(colorEnabled(io.stderr, io.env));
  const line = (stream: Stream, text: string) => stream.write(`${text}\n`);
  const verbose = opts.verbose === true;
  // Animate only on an interactive terminal; in CI and pipes print plain lines.
  const animate = io.stdout.isTTY === true && !io.env.CI;

  const logger: Logger = {
    verbose,
    info: (text) => line(io.stdout, text),
    success: (text) => line(io.stdout, `${out.green('✔')} ${text}`),
    warn: (text) => line(io.stderr, `${err.yellow('warning')} ${text}`),
    error(text, fix, details = []) {
      line(io.stderr, `${err.red(err.bold('error'))} ${text}`);
      for (const d of details) line(io.stderr, `  - ${d}`);
      if (fix) line(io.stderr, `  ${err.bold('Fix:')} ${fix}`);
    },
    debug(text) {
      if (verbose) line(io.stderr, err.dim(text));
    },
    spinner(text) {
      if (!animate) {
        line(io.stdout, `${text}…`);
        const done = (mark: string, t?: string) => {
          if (t) line(io.stdout, `${mark} ${t}`);
        };
        return {
          succeed: (t) => done(out.green('✔'), t),
          fail: (t) => done(out.red('✖'), t),
          stop: () => undefined,
        };
      }
      let frame = 0;
      const draw = () => io.stdout.write(`\r${out.cyan(FRAMES[frame++ % FRAMES.length]!)} ${text}`);
      draw();
      const timer = setInterval(draw, SPINNER_INTERVAL_MS);
      const end = (final?: string) => {
        clearInterval(timer);
        io.stdout.write('\r\x1b[2K');
        if (final) line(io.stdout, final);
      };
      return {
        succeed: (t = text) => end(`${out.green('✔')} ${t}`),
        fail: (t = text) => end(`${out.red('✖')} ${t}`),
        stop: () => end(),
      };
    },
  };
  return logger;
}
