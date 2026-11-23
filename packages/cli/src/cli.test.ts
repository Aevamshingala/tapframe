import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { CONFIG_DEFAULTS_NOTICE, CoreError, parseConfig } from '@tapframe/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkArgs, parseDevice, parseLook } from './args.js';
import { CLI_VERSION, run } from './cli.js';
import type { Detector } from './commands/init.js';
import { loadProjectConfig } from './config.js';
import { CliError, EXIT, toCliError } from './errors.js';
import { addGitignoreEntries } from './gitignore.js';
import { colorEnabled, createLogger, SPINNER_INTERVAL_MS, type Io } from './logger.js';

const ESC = '\x1b[';

function streams(tty = false) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    stdout: { write: (t: string) => out.push(t), isTTY: tty },
    stderr: { write: (t: string) => err.push(t), isTTY: tty },
    out: () => out.join(''),
    err: () => err.join(''),
  };
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tapframe-cli-'));
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(dir, { recursive: true, force: true });
});

async function cli(argv: string[], opts: { env?: Io['env']; detectors?: Detector[] } = {}) {
  const s = streams();
  const code = await run(
    argv,
    { cwd: dir, stdout: s.stdout, stderr: s.stderr, env: opts.env ?? {} },
    {
      ...(opts.detectors ? { detectors: opts.detectors } : {}),
    },
  );
  return { code, out: s.out(), err: s.err() };
}

const configText = () => readFile(join(dir, 'tapframe.config.json'), 'utf8');
const gitignore = () => readFile(join(dir, '.gitignore'), 'utf8');

describe('--version and --help', () => {
  it('--version and -v print the version and exit 0', async () => {
    for (const flag of ['--version', '-v']) {
      const r = await cli([flag]);
      expect(r).toMatchObject({ code: 0, out: `${CLI_VERSION}\n`, err: '' });
    }
  });

  it('--help lists the commands; <command> --help lists its options; plain text in a pipe', async () => {
    const root = await cli(['--help']);
    expect(root.code).toBe(0);
    expect(root.out).toContain('init');
    expect(root.out).not.toContain(ESC);
    const init = await cli(['init', '--help']);
    expect(init.code).toBe(0);
    for (const flag of ['--force', '--device', '--look', '--verbose'])
      expect(init.out).toContain(flag);
    expect((await cli(['init', '-h'])).out).toContain('--force');
  });

  it('--help never runs the command', async () => {
    await cli(['init', '--help']);
    await expect(configText()).rejects.toThrow();
  });
});

describe('invalid arguments exit 2 with the field and a fix', () => {
  it.each([
    [[], 'No command given.', 'tapframe --help'],
    [['build'], "'build' isn't a tapframe command.", 'Use one of: init'],
    [['init', '--colour'], '--colour: unknown option for tapframe init.', 'tapframe init --help'],
    [['init', 'extra'], "extra: tapframe init doesn't take this argument.", 'tapframe init --help'],
    [['init', '--device'], '--device: needs a value.', '--device <value>'],
    [['init', '--device', '--force'], '--device: needs a value.', '--device <value>'],
    [['init', '--device='], '--device: needs a value.', '--device <value>'],
    [
      ['init', '--force=yes'],
      "--force: is a switch and doesn't take a value.",
      '--force on its own',
    ],
    [
      ['init', '--device', 'nokia'],
      "--device: 'nokia' isn't a device preset.",
      'pixel-8, galaxy-s24',
    ],
    [['init', '--look', 'windows'], "--look: 'windows' isn't a platform look.", 'android or ios'],
    [['--nope', 'init'], "'--nope' isn't", ''],
  ])('%j', async (argv, message, fix) => {
    const r = await cli(argv);
    expect(r.code).toBe(EXIT.invalid);
    if (argv[0] === '--nope') {
      // An unknown option before the command: the command is still found, the option refused.
      expect(r.err).toContain('--nope: unknown option for tapframe.');
      return;
    }
    expect(r.err).toContain(`error ${message}`);
    expect(r.err).toContain(`Fix: `);
    expect(r.err).toContain(fix);
    await expect(configText()).rejects.toThrow(); // nothing written
  });
});

describe('tapframe init', () => {
  it('writes a config that loads, with the defaults, and adds both .gitignore entries', async () => {
    const r = await cli(['init']);
    expect(r.code).toBe(0);
    const text = await configText();
    expect(JSON.parse(text)).toEqual({ device: 'pixel-8', look: 'android', startPath: '/' });
    expect(parseConfig(text).config).toMatchObject({ device: 'pixel-8', look: 'android' });
    expect(await gitignore()).toBe('.tapframe/\ndist/*.tapframe\n');
    expect(r.out).toContain('Wrote tapframe.config.json.');
    expect(r.out).toContain('Added .tapframe/ and dist/*.tapframe to .gitignore.');
  });

  it('--device and --look (also as --flag=value) go into the config', async () => {
    expect((await cli(['init', '--device', 'galaxy-s24', '--look', 'IOS'])).code).toBe(0);
    expect(JSON.parse(await configText())).toMatchObject({ device: 'galaxy-s24', look: 'ios' });
    expect((await cli(['init', '--force', '--device=iphone-16'])).code).toBe(0);
    expect(JSON.parse(await configText())).toMatchObject({ device: 'iphone-16', look: 'android' });
  });

  it('refuses to overwrite an existing config without --force (exit 2, file untouched)', async () => {
    const mine = '{ "device": "iphone-se", "name": "Mine" }\n';
    await writeFile(join(dir, 'tapframe.config.json'), mine);
    const r = await cli(['init', '--device', 'pixel-8']);
    expect(r.code).toBe(EXIT.invalid);
    expect(r.err).toContain('tapframe.config.json already exists, so it was left as it is.');
    expect(r.err).toContain('tapframe init --force');
    expect(await configText()).toBe(mine);
    await expect(gitignore()).rejects.toThrow(); // nothing else changed either

    const forced = await cli(['init', '--force']);
    expect(forced.code).toBe(0);
    expect(forced.out).toContain('Replaced tapframe.config.json.');
    expect(JSON.parse(await configText())).toEqual({
      device: 'pixel-8',
      look: 'android',
      startPath: '/',
    });
  });

  it('appends the .gitignore entries once, keeping existing lines', async () => {
    await writeFile(join(dir, '.gitignore'), 'node_modules/\n');
    await cli(['init']);
    await cli(['init', '--force']);
    await cli(['init', '--force']);
    expect(await gitignore()).toBe('node_modules/\n.tapframe/\ndist/*.tapframe\n');
  });

  it('asks the detectors in order and reports the first match', async () => {
    const calls: string[] = [];
    const det = (id: Detector['id'], hit: boolean): Detector => ({
      id,
      detect: async (d) => (calls.push(`${id}:${d === dir}`), hit),
    });
    const r = await cli(['init'], {
      detectors: [det('expo', false), det('react-native', true), det('flutter', true)],
    });
    expect(calls).toEqual(['expo:true', 'react-native:true']);
    expect(r.out).toContain('Detected a React Native project.');
    expect(r.err).not.toContain('warning');
  });

  it('without detectors it says detection is not available yet, and still writes the config', async () => {
    const r = await cli(['init']);
    expect(r.code).toBe(0);
    expect(r.err).toContain("warning Framework detection isn't available yet");
    expect(r.err).not.toContain('No Expo');
    expect(await configText()).toContain('pixel-8');
  });

  it('with no framework found it still writes the config, with a warning', async () => {
    const r = await cli(['init'], { detectors: [{ id: 'expo', detect: async () => false }] });
    expect(r.code).toBe(0);
    expect(r.err).toContain('warning No Expo, React Native or Flutter project found');
    expect(await configText()).toContain('pixel-8');
  });

  it('an unexpected error exits 10; the stack is printed only with --verbose', async () => {
    const boom: Detector = {
      id: 'expo',
      detect: async () => {
        throw new Error('disk on fire');
      },
    };
    const quiet = await cli(['init'], { detectors: [boom] });
    expect(quiet.code).toBe(EXIT.unexpected);
    expect(quiet.err).toContain('Something went wrong: disk on fire');
    expect(quiet.err).toContain('--verbose');
    expect(quiet.err).not.toMatch(/\n\s+at /);
    const loud = await cli(['init', '--verbose'], { detectors: [boom] });
    expect(loud.code).toBe(EXIT.unexpected);
    expect(loud.err).toMatch(/Error: disk on fire\n\s+at /);
  });
});

describe('config loading for later commands', () => {
  const logged = () => {
    const s = streams();
    return { s, log: createLogger({ cwd: dir, stdout: s.stdout, stderr: s.stderr, env: {} }) };
  };

  it('prints CONFIG_DEFAULTS_NOTICE when there is no config', async () => {
    const { s, log } = logged();
    const loaded = await loadProjectConfig(dir, log);
    expect(loaded.found).toBe(false);
    expect(s.out()).toBe(`${CONFIG_DEFAULTS_NOTICE}\n`);
  });

  it('prints one warning per unknown key, and no notice', async () => {
    await writeFile(
      join(dir, 'tapframe.config.json'),
      JSON.stringify({ devise: 'pixel-8', seed: { netwrk: 'x.har' }, extra: 1 }),
    );
    const { s, log } = logged();
    await loadProjectConfig(dir, log);
    expect(s.out()).toBe('');
    const warnings = s.err().trim().split('\n');
    expect(warnings).toHaveLength(3);
    expect(warnings.every((w) => w.startsWith('warning Unknown key'))).toBe(true);
    expect(s.err()).toContain("did you mean 'device'?");
  });

  it('an invalid config becomes exit 2 with each field path and the fix', async () => {
    await writeFile(join(dir, 'tapframe.config.json'), JSON.stringify({ look: 'windows' }));
    const { log } = logged();
    const thrown = await loadProjectConfig(dir, log).catch((e: unknown) => e);
    const { error, unexpected } = toCliError(thrown);
    expect(unexpected).toBeUndefined();
    expect(error.exitCode).toBe(EXIT.invalid);
    expect(error.details.join('\n')).toContain('look:');
    expect(error.fix).toBeTruthy();
  });
});

describe('errors → exit codes', () => {
  it('maps CliError as given, input CoreErrors to 2 and anything else to 10', () => {
    expect(toCliError(new CliError(EXIT.toolchain, 'x')).error.exitCode).toBe(4);
    expect(toCliError(new CoreError('invalid-seed', 'bad HAR', 'fix it')).error).toMatchObject({
      exitCode: 2,
      message: 'bad HAR',
      fix: 'fix it',
    });
    const other = toCliError(new CoreError('unsafe-path', 'nope'));
    expect(other.error.exitCode).toBe(10);
    expect(other.unexpected).toBeInstanceOf(CoreError);
    expect(toCliError('a string').error.message).toBe('Something went wrong: a string');
  });
});

describe('argument helpers', () => {
  it('parseDevice and parseLook', () => {
    expect(parseDevice(' iphone-se ')).toBe('iphone-se');
    expect(() => parseDevice('toString')).toThrow(CliError); // not an inherited property
    expect(parseLook('Android')).toBe('android');
    expect(() => parseLook('')).toThrow(CliError);
  });

  it('checkArgs accepts known flags, aliases, --no-<boolean> and stops at --', () => {
    const defs = {
      force: { type: 'boolean' },
      out: { type: 'string', alias: 'o' },
    } as const;
    expect(() =>
      checkArgs('x', ['--force', '--no-force', '-o', 'dir', '--out=d'], defs),
    ).not.toThrow();
    expect(() => checkArgs('x', ['--', 'anything', '--goes'], defs)).not.toThrow();
    expect(() => checkArgs('x', ['--no-out'], defs)).toThrow(/unknown option/);
  });
});

describe('.gitignore entries', () => {
  it('adds only what is missing; equivalent spellings count as present', () => {
    expect(addGitignoreEntries('')).toEqual({
      text: '.tapframe/\ndist/*.tapframe\n',
      added: ['.tapframe/', 'dist/*.tapframe'],
    });
    expect(addGitignoreEntries('/.tapframe\n  dist/*.tapframe  \n').added).toEqual([]);
    expect(addGitignoreEntries('.tapframe/\n').text).toBe('.tapframe/\ndist/*.tapframe\n');
  });

  it('keeps CRLF line endings and adds a newline to a last line without one', () => {
    expect(addGitignoreEntries('node_modules\r\nbuild').text).toBe(
      'node_modules\r\nbuild\r\n.tapframe/\r\ndist/*.tapframe\r\n',
    );
  });
});

describe('logger', () => {
  it('colour only on a TTY, never with NO_COLOR or TERM=dumb; FORCE_COLOR forces it', () => {
    expect(colorEnabled({ write: () => 0, isTTY: true }, {})).toBe(true);
    expect(colorEnabled({ write: () => 0 }, {})).toBe(false);
    expect(colorEnabled({ write: () => 0, isTTY: true }, { NO_COLOR: '1' })).toBe(false);
    expect(colorEnabled({ write: () => 0, isTTY: true }, { TERM: 'dumb' })).toBe(false);
    expect(colorEnabled({ write: () => 0 }, { FORCE_COLOR: '1' })).toBe(true);
    expect(colorEnabled({ write: () => 0, isTTY: true }, { FORCE_COLOR: '1', NO_COLOR: '1' })).toBe(
      false,
    );
  });

  it('errors list each detail and the fix on stderr; debug only with verbose', () => {
    const s = streams();
    const io = { cwd: dir, stdout: s.stdout, stderr: s.stderr, env: {} };
    const log = createLogger(io);
    log.error('Bad config.', 'Fix the fields.', ['look: invalid', 'device: invalid']);
    log.debug('hidden');
    createLogger(io, { verbose: true }).debug('shown');
    expect(s.err()).toBe(
      'error Bad config.\n  - look: invalid\n  - device: invalid\n  Fix: Fix the fields.\nshown\n',
    );
    expect(s.out()).toBe('');
  });

  it('spinner in a pipe or CI: plain lines, no animation', () => {
    for (const [tty, env] of [
      [false, {}],
      [true, { CI: 'true' }],
    ] as const) {
      const s = streams(tty);
      const sp = createLogger({ cwd: dir, stdout: s.stdout, stderr: s.stderr, env }).spinner(
        'Building',
      );
      sp.succeed('Built');
      expect(stripVTControlCharacters(s.out())).toBe('Building…\n✔ Built\n');
    }
  });

  it('spinner on a terminal animates, then clears its line for the result', () => {
    vi.useFakeTimers();
    const s = streams(true);
    const sp = createLogger({ cwd: dir, stdout: s.stdout, stderr: s.stderr, env: {} }).spinner(
      'Building',
    );
    vi.advanceTimersByTime(SPINNER_INTERVAL_MS * 3);
    sp.fail('Build failed');
    const out = s.out();
    expect(out.match(/\r/g)!.length).toBeGreaterThanOrEqual(5); // 4 frames + the clear
    expect(out).toContain('\r\x1b[2K');
    expect(out.endsWith('Build failed\n')).toBe(true);
    vi.advanceTimersByTime(SPINNER_INTERVAL_MS * 5);
    expect(s.out()).toBe(out); // stopped
  });
});
