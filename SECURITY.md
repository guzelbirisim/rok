# Security policy

Thanks for helping keep Rok and its players safe.

## Reporting a vulnerability

Please report security problems privately, never in a public issue, pull request or Discord message.

1. Go to the repository's **Security** tab and choose **Report a vulnerability** (GitHub private vulnerability reporting).
2. If that isn't available, open a regular issue titled "Security contact request" that says only that you'd like a private contact. Don't include any details; we'll reply with a private channel.

A good report says what is affected, how to reproduce it (steps or a small proof of concept), and what an attacker could do with it.

## What to expect

- We aim to confirm we received your report within 3 days and to give a first assessment within 7 days.
- We'll keep you updated while we fix it and tell you when the fix is live.
- Rok is maintained by a small team, so complex issues can take longer. We'll say so.
- We're happy to credit you in the fix's release notes, unless you'd rather stay anonymous.

There is no paid bug bounty.

## Scope

In scope:

- The code in this repository: the server (`apps/server`), the website and Discord Activity (`apps/web`), and the shared packages.
- The official hosted service at https://rok.guzelbirisim.com and the official Rok Discord app.

Examples: account takeover, getting or changing another player's data, deciding game results or ratings you shouldn't, bypassing sign-in, leaking secrets, server-side request forgery, injection.

Out of scope:

- Forks and copies hosted by other people. Report those to their operators.
- Vulnerabilities in Discord, GitHub, chess.com, Lichess or other third-party services. Report them to those services.
- Problems in dependencies that Rok can't be shown to be affected by.
- Missing best-practice headers or reports from automated scanners without a demonstrated impact.

## Rules for testing

- Test on your own local copy whenever you can (see CONTRIBUTING.md). It runs the same code.
- On the hosted service, use only your own accounts. Never access, change or delete other players' data, and never disrupt their games.
- No denial of service, load testing, spam or social engineering of players or maintainers.
- Stop and report as soon as you've shown the problem; don't keep data you came across.
- Give us reasonable time to fix the issue before you share it publicly.

We won't take action against anyone who follows these rules in good faith.
