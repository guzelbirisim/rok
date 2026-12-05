/**
 * Shows the app's Entry Point command (the App Launcher's "Launch") and, with --apply, switches its
 * handler to APP_HANDLER (1), so Discord sends launches to our interactions endpoint and Rok posts its
 * own follow-ups instead of Discord's "started playing" message. Needs the interactions endpoint set
 * in the Developer Portal first, or launches stop working.
 *
 *   node --env-file=.env --import tsx apps/server/scripts/discord-entry-point.ts           # print only
 *   node --env-file=.env --import tsx apps/server/scripts/discord-entry-point.ts --apply   # switch it
 *
 * Reads DISCORD_CLIENT_ID and DISCORD_BOT_TOKEN. Docs:
 * https://discord.com/developers/docs/interactions/application-commands#entry-point-handlers
 */
import { z } from 'zod';

const API = 'https://discord.com/api/v10';
const PRIMARY_ENTRY_POINT = 4;
const APP_HANDLER = 1;
const HANDLERS: Record<number, string> = {
  1: 'APP_HANDLER (Rok answers launches)',
  2: 'DISCORD_LAUNCH_ACTIVITY (Discord answers launches)',
};

const env = z.object({ DISCORD_CLIENT_ID: z.string().min(1), DISCORD_BOT_TOKEN: z.string().min(1) }).parse(process.env);
const apply = process.argv.includes('--apply');

const command = z.object({
  id: z.string(),
  name: z.string(),
  type: z.number(),
  handler: z.number().optional(),
  integration_types: z.array(z.number()).nullish(),
  contexts: z.array(z.number()).nullish(),
});

async function call(path: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

function describe(entry: z.infer<typeof command>): string {
  return [
    `Entry Point command "${entry.name}" (${entry.id})`,
    `  handler:           ${entry.handler ?? '?'} ${HANDLERS[entry.handler ?? 0] ?? ''}`,
    // 0 server install, 1 user install.
    `  integration_types: ${JSON.stringify(entry.integration_types ?? 'app default')}`,
    // 0 servers, 1 DMs with the app, 2 DMs and group DMs.
    `  contexts:          ${JSON.stringify(entry.contexts ?? 'all')}`,
  ].join('\n');
}

const commands = z.array(command).parse(await call(`/applications/${env.DISCORD_CLIENT_ID}/commands`));
const entry = commands.find((c) => c.type === PRIMARY_ENTRY_POINT);
if (!entry) {
  console.error('No Entry Point command. Turn on Activities in the Developer Portal; Discord then creates "Launch".');
  process.exit(1);
}
console.log(describe(entry));
if (entry.integration_types && !entry.integration_types.includes(1)) {
  console.log('Note: not available to user installs (integration type 1). Turn on User Install in the Portal to launch Rok anywhere.');
}
if (entry.contexts && !entry.contexts.includes(2)) console.log('Note: not available in DMs and group DMs (context 2).');

if (!apply) {
  if (entry.handler !== APP_HANDLER) console.log('\nRun again with --apply to switch the handler to APP_HANDLER.');
} else if (entry.handler === APP_HANDLER) {
  console.log('\nAlready APP_HANDLER: nothing to do.');
} else {
  const updated = command.parse(
    await call(`/applications/${env.DISCORD_CLIENT_ID}/commands/${entry.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ handler: APP_HANDLER }),
    }),
  );
  console.log(`\nSwitched.\n${describe(updated)}`);
}
