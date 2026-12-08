// The `tapframe` command. citty defines the commands and renders usage; this file does the
// dispatch so every outcome maps to a spec exit code (citty's runMain always exits 1).
import { stripVTControlCharacters } from 'node:util';
import { defineCommand, renderUsage, runCommand, type ArgsDef, type CommandDef } from 'citty';
import { checkArgs, GLOBAL_ARGS, parseDevice, parseLook } from './args.js';
import { detectors as expoDetectors } from '@tapframe/adapter-expo';
import { detectProject as detectFlutter } from '@tapframe/adapter-flutter';
import { runBuild, type BuildAdapters } from './commands/build.js';
import { runDoctor } from './commands/doctor.js';
import { runPreview, runServeRuntime, type ServeDeps } from './commands/preview.js';
import { runInit, type Detector } from './commands/init.js';
import { runRecord, type RecordDeps } from './commands/record.js';
import { CliError, EXIT, toCliError, type ExitCode } from './errors.js';
import { colorEnabled, createLogger, type Io, type Logger } from './logger.js';
import { parsePort } from './serve.js';

declare const __CLI_VERSION__: string;
export const CLI_VERSION = typeof __CLI_VERSION__ === 'string' ? __CLI_VERSION__ : '0.0.0';

export type RunOptions = {
  /** Framework detectors for `init`, in order. Default: expo, react-native, flutter. */
  detectors?: readonly Detector[];
  /** The adapters `build` and `doctor` use. Default: Expo, then Flutter, with the CLI's assets. */
  buildAdapter?: BuildAdapters;
  /** Server hooks for `preview` / `serve-runtime` (tests: asset folders, opener, when to stop). */
  serve?: ServeDeps;
  /** Hooks for `record` (tests: dev server, when to stop). */
  record?: RecordDeps;
};

const DEFAULT_DETECTORS: readonly Detector[] = [
  ...expoDetectors,
  { id: 'flutter', detect: (dir) => detectFlutter(dir) },
];

const initArgs = {
  force: { type: 'boolean', description: 'Replace an existing tapframe.config.json' },
  device: { type: 'string', description: 'Device preset, e.g. pixel-8', valueHint: 'key' },
  look: { type: 'string', description: 'Platform look: android or ios', valueHint: 'look' },
  ...GLOBAL_ARGS,
} as const satisfies ArgsDef;

const doctorArgs = {
  json: { type: 'boolean', description: 'Print the report as JSON (messages go to stderr)' },
  ...GLOBAL_ARGS,
} as const satisfies ArgsDef;

const buildArgs = {
  out: { type: 'string', description: 'Output folder (default: dist)', valueHint: 'dir' },
  device: { type: 'string', description: 'Device preset, e.g. pixel-8', valueHint: 'key' },
  look: { type: 'string', description: 'Platform look: android or ios', valueHint: 'look' },
  'zip-ext': { type: 'boolean', description: 'Name the file .tapframe.zip' },
  'keep-temp': {
    type: 'boolean',
    description: 'Keep the build folder in .tapframe/ for inspection',
  },
  ...GLOBAL_ARGS,
} as const satisfies ArgsDef;

const previewArgs = {
  file: {
    type: 'string',
    description: 'Serve this .tapframe file instead of building',
    valueHint: 'path',
  },
  open: { type: 'boolean', default: true, description: 'Open the browser (--no-open to skip)' },
  port: {
    type: 'string',
    description: 'Playground port (default 4280); the runtime uses the next one',
    valueHint: 'port',
  },
  device: {
    type: 'string',
    description: 'Phone to show, e.g. iphone-16 (no rebuild)',
    valueHint: 'key',
  },
  look: { type: 'string', description: 'Platform look: android or ios', valueHint: 'look' },
  ...GLOBAL_ARGS,
} as const satisfies ArgsDef;

const recordArgs = {
  hosts: {
    type: 'string',
    description: 'API hosts to record, comma-separated (host, host:port or https://origin)',
    valueHint: 'list',
  },
  port: {
    type: 'string',
    description: 'Recording proxy port (default 4290)',
    valueHint: 'port',
  },
  force: { type: 'boolean', description: 'Replace an existing recording' },
  append: { type: 'boolean', description: 'Add to an existing recording' },
  open: { type: 'boolean', default: true, description: 'Open the browser (--no-open to skip)' },
  ...GLOBAL_ARGS,
} as const satisfies ArgsDef;

const serveRuntimeArgs = {
  port: { type: 'string', description: 'Port (default 4281)', valueHint: 'port' },
  ...GLOBAL_ARGS,
} as const satisfies ArgsDef;

/** citty's generics don't unify across commands with different args; usage and dispatch don't need them. */
const loose = (c: unknown) => c as CommandDef<ArgsDef>;

function commands(io: Io, log: (stdoutToStderr?: boolean) => Logger, opts: RunOptions) {
  return {
    init: defineCommand({
      meta: {
        name: 'init',
        description: 'Write tapframe.config.json and add the build folders to .gitignore',
      },
      args: initArgs,
      async run({ args }) {
        await runInit(
          {
            projectDir: io.cwd,
            force: args.force === true,
            ...(args.device !== undefined ? { device: parseDevice(args.device) } : {}),
            ...(args.look !== undefined ? { look: parseLook(args.look) } : {}),
            detectors: opts.detectors ?? DEFAULT_DETECTORS,
          },
          log(),
        );
      },
    }),
    doctor: defineCommand({
      meta: {
        name: 'doctor',
        description: 'Check which dependencies work on web, are shimmed, or block the build',
      },
      args: doctorArgs,
      run: ({ args }) =>
        runDoctor(
          { projectDir: io.cwd, json: args.json === true },
          log(args.json === true),
          io,
          opts.buildAdapter,
        ),
    }),
    build: defineCommand({
      meta: { name: 'build', description: 'Build the app into a .tapframe file' },
      args: buildArgs,
      run: ({ args }) =>
        runBuild(
          {
            projectDir: io.cwd,
            cliVersion: CLI_VERSION,
            ...(args.out !== undefined ? { out: args.out } : {}),
            ...(args.device !== undefined ? { device: parseDevice(args.device) } : {}),
            ...(args.look !== undefined ? { look: parseLook(args.look) } : {}),
            zipExt: args['zip-ext'] === true,
            keepTemp: args['keep-temp'] === true,
          },
          log(),
          opts.buildAdapter,
        ),
    }),
    preview: defineCommand({
      meta: {
        name: 'preview',
        description: 'Build (or use --file) and play the demo in a local playground',
      },
      args: previewArgs,
      run: ({ args }) =>
        runPreview(
          {
            projectDir: io.cwd,
            cliVersion: CLI_VERSION,
            ...(args.file !== undefined ? { file: args.file } : {}),
            ...(args.port !== undefined ? { port: parsePort(args.port) } : {}),
            ...(args.device !== undefined ? { device: parseDevice(args.device) } : {}),
            ...(args.look !== undefined ? { look: parseLook(args.look) } : {}),
            open: args.open !== false,
          },
          log(),
          { ...(opts.buildAdapter ? { buildAdapter: opts.buildAdapter } : {}), ...opts.serve },
        ),
    }),
    record: defineCommand({
      meta: {
        name: 'record',
        description:
          "Run the app's web dev server and record responses from --hosts to seed/network.har",
      },
      args: recordArgs,
      run: ({ args }) =>
        runRecord(
          {
            projectDir: io.cwd,
            cliVersion: CLI_VERSION,
            ...(args.hosts !== undefined ? { hosts: args.hosts } : {}),
            ...(args.port !== undefined ? { port: parsePort(args.port) } : {}),
            force: args.force === true,
            append: args.append === true,
            open: args.open !== false,
          },
          log(),
          { ...(opts.buildAdapter ? { buildAdapter: opts.buildAdapter } : {}), ...opts.record },
        ),
    }),
    'serve-runtime': defineCommand({
      meta: {
        name: 'serve-runtime',
        description: 'Serve only the runtime, to test a demo on your own local site',
      },
      args: serveRuntimeArgs,
      run: ({ args }) =>
        runServeRuntime(
          { ...(args.port !== undefined ? { port: parsePort(args.port) } : {}) },
          log(),
          opts.serve,
        ),
    }),
  };
}

/** Runs the CLI with `argv` (without node and the script) and returns the exit code. */
export async function run(
  argv: readonly string[],
  io: Io,
  opts: RunOptions = {},
): Promise<ExitCode> {
  const verbose = argv.includes('--verbose');
  const log = createLogger(io, { verbose });
  const subCommands = commands(
    io,
    (toStderr) => (toStderr ? createLogger({ ...io, stdout: io.stderr }, { verbose }) : log),
    opts,
  );
  const root = defineCommand({
    meta: {
      name: 'tapframe',
      version: CLI_VERSION,
      description:
        'Build your app into a .tapframe file and play it in a phone frame on any web page.',
    },
    args: GLOBAL_ARGS,
    subCommands,
  });

  // citty colours its usage text unconditionally; keep it plain for pipes, CI and NO_COLOR.
  const usage = async (cmd: unknown, parent?: unknown) => {
    const text = await renderUsage(loose(cmd), parent === undefined ? undefined : loose(parent));
    return `${colorEnabled(io.stdout, io.env) ? text : stripVTControlCharacters(text)}\n`;
  };
  const name = argv.find((a) => !a.startsWith('-'));
  const command = name !== undefined ? subCommands[name as keyof typeof subCommands] : undefined;
  try {
    if (argv.includes('--help') || argv.includes('-h')) {
      io.stdout.write(await usage(command ?? root, command ? root : undefined));
      return EXIT.ok;
    }
    if (argv.length === 1 && (argv[0] === '--version' || argv[0] === '-v')) {
      io.stdout.write(`${CLI_VERSION}\n`);
      return EXIT.ok;
    }
    if (name === undefined) {
      io.stdout.write(await usage(root));
      throw new CliError(
        EXIT.invalid,
        'No command given.',
        'Run tapframe --help to see the commands.',
      );
    }
    if (!command) {
      throw new CliError(
        EXIT.invalid,
        `'${name}' isn't a tapframe command.`,
        `Use one of: ${Object.keys(subCommands).join(', ')}. Run tapframe --help for details.`,
      );
    }
    const index = argv.indexOf(name);
    const before = argv.slice(0, index);
    const rest = argv.slice(index + 1);
    checkArgs('', before, GLOBAL_ARGS);
    checkArgs(name, rest, command.args as ArgsDef);
    const { result } = await runCommand(loose(command), { rawArgs: rest });
    return typeof result === 'number' ? (result as ExitCode) : EXIT.ok;
  } catch (thrown) {
    const { error, unexpected } = toCliError(thrown);
    log.error(error.message, error.fix, error.details);
    if (unexpected && verbose && unexpected.stack) log.debug(unexpected.stack);
    return error.exitCode;
  }
}
