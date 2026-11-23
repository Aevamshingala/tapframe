// Argument checks citty doesn't do: unknown options, stray positionals and flag values. Every
// failure names the flag and a fix, and exits 2 (spec › Exit codes).
import { devices } from '@tapframe/devices';
import type { ArgsDef } from 'citty';
import { invalidArg } from './errors.js';

export const LOOKS = ['android', 'ios'] as const;
export type Look = (typeof LOOKS)[number];

/** Options every command accepts. */
export const GLOBAL_ARGS = {
  verbose: {
    type: 'boolean',
    description: 'Print more detail, and the stack of unexpected errors',
  },
} as const satisfies ArgsDef;

/**
 * Rejects options a command doesn't define and positionals it doesn't take. `--no-<flag>` is
 * accepted for booleans, `--flag=value` for strings.
 */
export function checkArgs(command: string, rawArgs: readonly string[], defs: ArgsDef): void {
  const names = new Map<string, ArgsDef[string]>();
  for (const [name, def] of Object.entries(defs)) {
    names.set(name, def);
    for (const alias of ['alias' in def ? (def.alias ?? []) : []].flat()) names.set(alias, def);
  }
  const cmd = command ? `tapframe ${command}` : 'tapframe';
  const help = `Run ${cmd} --help to see its options.`;
  for (let i = 0; i < rawArgs.length; i++) {
    const raw = rawArgs[i]!;
    if (raw === '--') break;
    if (!raw.startsWith('-') || raw === '-') {
      throw invalidArg(raw, `${cmd} doesn't take this argument.`, help);
    }
    const [flag, inline] = splitFlag(raw);
    const def =
      names.get(flag) ??
      (flag.startsWith('no-') ? booleanDef(names.get(flag.slice(3))) : undefined);
    if (!def) throw invalidArg(`--${flag}`, `unknown option for ${cmd}.`, help);
    if (def.type === 'string') {
      const value = inline ?? rawArgs[i + 1];
      if (value === undefined || (inline === undefined && value.startsWith('-')) || value === '') {
        throw invalidArg(`--${flag}`, 'needs a value.', `Pass it as --${flag} <value>. ${help}`);
      }
      if (inline === undefined) i++;
    } else if (inline !== undefined) {
      throw invalidArg(
        `--${flag}`,
        "is a switch and doesn't take a value.",
        `Pass --${flag} on its own.`,
      );
    }
  }
}

function splitFlag(raw: string): [string, string | undefined] {
  const body = raw.replace(/^--?/, '');
  const eq = body.indexOf('=');
  return eq < 0 ? [body, undefined] : [body.slice(0, eq), body.slice(eq + 1)];
}

const booleanDef = (def: ArgsDef[string] | undefined) =>
  def?.type === 'boolean' ? def : undefined;

/** `--device`: a preset key from devices.json. */
export function parseDevice(value: string): string {
  const v = value.trim();
  if (Object.prototype.hasOwnProperty.call(devices, v)) return v;
  throw invalidArg(
    '--device',
    `'${value}' isn't a device preset.`,
    `Use one of: ${Object.keys(devices).join(', ')}.`,
  );
}

/** `--look`: the platform look. */
export function parseLook(value: string): Look {
  const v = value.trim().toLowerCase();
  if ((LOOKS as readonly string[]).includes(v)) return v as Look;
  throw invalidArg('--look', `'${value}' isn't a platform look.`, `Use ${LOOKS.join(' or ')}.`);
}
