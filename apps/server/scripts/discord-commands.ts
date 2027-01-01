/**
 * Syncs the app's global Discord commands to Rok's list (`src/modules/interactions/commands.ts`).
 * Prints what differs; with --apply it PATCHes the Entry Point command (the App Launcher's /rok, its
 * handler APP_HANDLER so launches reach our interactions endpoint and Rok posts its own follow-ups),
 * upserts the chat-input commands, and deletes chat-input commands Rok retired (`REMOVED`). Other
 * chat-input commands it doesn't know are only reported. Set the interactions endpoint in the
 * Developer Portal and deploy the server that answers these commands first.
 *
 *   node --env-file=.env --import tsx apps/server/scripts/discord-commands.ts           # print the diff only
 *   node --env-file=.env --import tsx apps/server/scripts/discord-commands.ts --apply   # sync Discord to it
 *
 * Reads DISCORD_CLIENT_ID and DISCORD_BOT_TOKEN. Docs:
 * https://discord.com/developers/docs/interactions/application-commands
 */
import { z } from 'zod';
import { COMMAND_TYPE, type CommandPayload, commandPayloads } from '../src/modules/interactions/commands';

/** Chat-input commands Rok had and dropped: --apply deletes them from Discord. */
const REMOVED: readonly string[] = [];

const API = 'https://discord.com/api/v10';
const env = z.object({ DISCORD_CLIENT_ID: z.string().min(1), DISCORD_BOT_TOKEN: z.string().min(1) }).parse(process.env);
const apply = process.argv.includes('--apply');
const commandsPath = `/applications/${env.DISCORD_CLIENT_ID}/commands`;

const remoteCommand = z.object({
  id: z.string(),
  name: z.string(),
  type: z.number(),
  name_localizations: z.record(z.string(), z.string()).nullish(),
  description: z.string(),
  description_localizations: z.record(z.string(), z.string()).nullish(),
  handler: z.number().optional(),
  integration_types: z.array(z.number()).nullish(),
  contexts: z.array(z.number()).nullish(),
  default_member_permissions: z.string().nullish(),
});
type RemoteCommand = z.infer<typeof remoteCommand>;

async function call(path: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

/** One line per field that differs: `field: old → new`, and per language for the localizations. */
function differences(want: CommandPayload, have: RemoteCommand): string[] {
  const lines: string[] = [];
  const show = (value: unknown) => JSON.stringify(value ?? null);
  const field = (name: string, from: unknown, to: unknown) => {
    if (show(from) !== show(to)) lines.push(`${name}: ${show(from)} → ${show(to)}`);
  };
  const localized = (name: string, from: Record<string, string> | null | undefined, to: Record<string, string>) => {
    for (const locale of [...new Set([...Object.keys(from ?? {}), ...Object.keys(to)])].sort()) {
      field(`${name}.${locale}`, from?.[locale], to[locale]);
    }
  };
  const sorted = (list: readonly number[] | null | undefined) => (list ? [...list].sort((a, b) => a - b) : list);
  field('name', have.name, want.name);
  localized('name_localizations', have.name_localizations, want.name_localizations);
  field('description', have.description, want.description);
  localized('description_localizations', have.description_localizations, want.description_localizations);
  field('integration_types', sorted(have.integration_types), sorted(want.integration_types));
  field('contexts', sorted(have.contexts), sorted(want.contexts));
  field('default_member_permissions', have.default_member_permissions, want.default_member_permissions);
  if (want.handler !== undefined) field('handler', have.handler, want.handler);
  return lines;
}

type Step =
  | { kind: 'patch'; id: string; want: CommandPayload }
  | { kind: 'post'; want: CommandPayload }
  | { kind: 'delete'; id: string; name: string };

const remote = z.array(remoteCommand).parse(await call(`${commandsPath}?with_localizations=true`));
const steps: Step[] = [];
const out: string[] = [];
const indent = (lines: string[]) => lines.map((l) => `    ${l}`);

const payloads = commandPayloads();
for (const want of payloads) {
  if (want.type === COMMAND_TYPE.PRIMARY_ENTRY_POINT) {
    const entry = remote.find((c) => c.type === COMMAND_TYPE.PRIMARY_ENTRY_POINT);
    if (!entry) {
      console.error('No Entry Point command. Turn on Activities in the Developer Portal; Discord then creates "Launch".');
      process.exit(1);
    }
    const diff = differences(want, entry);
    if (diff.length === 0) out.push(`  = /${want.name} (entry point ${entry.id})`);
    else {
      out.push(`  ~ /${entry.name} → /${want.name} (entry point ${entry.id}, PATCH)`, ...indent(diff));
      steps.push({ kind: 'patch', id: entry.id, want });
    }
    continue;
  }
  const have = remote.find((c) => c.type === want.type && c.name === want.name);
  if (!have) {
    out.push(`  + /${want.name} (new, POST)`, ...indent(differences(want, { id: '', name: '', type: want.type, description: '' })));
    steps.push({ kind: 'post', want });
    continue;
  }
  const diff = differences(want, have);
  if (diff.length === 0) out.push(`  = /${want.name} (${have.id})`);
  else {
    out.push(`  ~ /${want.name} (${have.id}, POST upsert)`, ...indent(diff));
    steps.push({ kind: 'post', want });
  }
}

const wanted = new Set(payloads.map((c) => c.name));
for (const have of remote) {
  if (have.type !== COMMAND_TYPE.CHAT_INPUT || wanted.has(have.name)) continue;
  if (REMOVED.includes(have.name)) {
    out.push(`  - /${have.name} (${have.id}, retired, DELETE)`);
    steps.push({ kind: 'delete', id: have.id, name: have.name });
  } else {
    out.push(`  ? /${have.name} (${have.id}) is not Rok's: left alone (add it to REMOVED to delete it)`);
  }
}

console.log(`Discord global commands of app ${env.DISCORD_CLIENT_ID} (= same, ~ change, + new, - delete):`);
console.log(out.join('\n'));

if (steps.length === 0) {
  console.log('\nIn sync: nothing to do.');
} else if (!apply) {
  console.log(`\n${steps.length} change(s). Dry run: run again with --apply to make them.`);
} else {
  for (const step of steps) {
    if (step.kind === 'delete') {
      await call(`${commandsPath}/${step.id}`, { method: 'DELETE' });
      console.log(`Deleted /${step.name}.`);
    } else if (step.kind === 'patch') {
      const { type: _type, ...body } = step.want;
      await call(`${commandsPath}/${step.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      console.log(`Updated the entry point: /${step.want.name}.`);
    } else {
      await call(commandsPath, { method: 'POST', body: JSON.stringify(step.want) });
      console.log(`Saved /${step.want.name}.`);
    }
  }
  console.log('\nDone. Discord can take a few minutes to show the changes.');
}
