import { Email, LegalPage, LegalSection } from './LegalPage';

export function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="Rok keeps only what it needs to run your games, quests and lessons. No ads, no selling, no tracking."
    >
      <LegalSection title="Who we are">
        <p>
          Rok is a free hobby chess app for Discord and the web. It is run by its developer as a hobby, not by a company. Questions? Email{' '}
          <Email />.
        </p>
      </LegalSection>

      <LegalSection title="What we collect and why">
        <ul>
          <li>
            <strong>Your Discord account.</strong> When you sign in with Discord we get your Discord user id, username, display name and
            avatar. On the website we ask Discord for the <code>identify</code> permission only. Inside Discord the Activity also asks for{' '}
            <code>rpc.activities.write</code>, which lets Rok show what you're playing in your Discord status. We never see your email or
            password.
          </li>
          <li>
            <strong>Where you open Rok in Discord.</strong> The Discord server and channel ids, so friends in the same channel share a room,
            and for server leaderboards, server tournaments and the Daily quest posts.
          </li>
          <li>
            <strong>Your games.</strong> Players, moves, move times, results and the server a game was played in. Anyone with a game's link
            can view it, and your profile page shows your name, avatar and games.
          </li>
          <li>
            <strong>Daily quest.</strong> Your attempts, moves, stars and streaks.
          </li>
          <li>
            <strong>Learn.</strong> Your lesson, puzzle and drill progress, your opening repertoire and review schedule, and training plans.
          </li>
          <li>
            <strong>Tournaments</strong> you host or join, with pairings and results.
          </li>
          <li>
            <strong>chess.com, if you link it.</strong> The chess.com username you enter, plus public data we then fetch from chess.com's
            public API: your public profile stats and public game archives, and any games you import.
          </li>
          <li>
            <strong>Access records.</strong> For security and to fix problems, the web server in front of Rok keeps a record of each
            request: your IP address, the time, the address asked for and your browser details. These records are deleted automatically
            after 72 hours at most.
          </li>
          <li>
            <strong>App logs.</strong> Rok's own server logs which address was asked for, and errors, without your IP address. The central
            log copy is deleted after 72 hours, and the server's own log files are overwritten as they fill up.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="What stays in your browser">
        <p>
          Some things are saved only on your device, in your browser's local storage, under keys that start with <code>chessdc.</code>:
        </p>
        <ul>
          <li>
            <code>chessdc.token</code>: your sign-in token. It expires after 30 days, and signing out removes it.
          </li>
          <li>
            <code>chessdc.settings</code>: board, pieces, sounds and tips settings. We don't keep settings on our server.
          </li>
          <li>
            Games against the computer and coach training in progress (<code>chessdc.computer.*</code>, <code>chessdc.learn.*</code>),
            cached game reviews (<code>chessdc.review.*</code>) and small choices like <code>chessdc.simul.autoJump</code>.
          </li>
        </ul>
        <p>
          We use two short-lived cookies, only while you sign in on the website. Both are HttpOnly and sent only to our sign-in addresses:{' '}
          <code>rok_oauth</code> (10 minutes, stops someone else finishing your sign-in) and <code>rok_handoff</code> (1 minute, passes your
          sign-in back to the page safely). We don't use a session cookie, and inside Discord no cookies are set.
        </p>
      </LegalSection>

      <LegalSection title="What the bot posts">
        <p>
          If the Rok bot is in your Discord server, it posts the Daily quest card in the channel where people played, and the next day's
          summary. These show players' display names and may mention players. The bot also posts when someone taps Post recap on a quest
          result or shares a game to the channel.
        </p>
      </LegalSection>

      <LegalSection title="What we don't do">
        <ul>
          <li>No ads.</li>
          <li>We don't sell your personal data or share it with anyone for their own use.</li>
          <li>No analytics or tracking scripts.</li>
          <li>The chess engine (Stockfish) runs in your browser or on our own server.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Other services">
        <ul>
          <li>
            <strong>Discord</strong>: sign-in, the Activity, avatars and bot messages. Discord's own privacy policy covers what Discord
            does.
          </li>
          <li>
            <strong>chess.com</strong>: only if you link an account. We read its public API with the username you gave.
          </li>
          <li>
            <strong>Endgame tablebase</strong>: this is off right now. If we turn it on, our server will look up board positions for some
            endgame lessons in a public tablebase (Lichess). Only the position is sent, nothing about you.
          </li>
          <li>
            <strong>Backup storage</strong>: an encrypted copy of our database is kept with a cloud storage provider in the EU (Backblaze
            B2). They store it but can't read it.
          </li>
          <li>Puzzle and opening data come from public datasets. They contain no personal data.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Where and how long">
        <p>Your data is stored on our own servers. We keep it while you use Rok.</p>
        <p>
          We make an encrypted backup every day. The copy on our server is kept for 7 days, and the copy in backup storage for up to about
          32 days. Backups can't be changed one record at a time, so they are deleted as a whole when they expire.
        </p>
        <p>
          Want a copy of your data, or want it deleted? Email <Email /> with your Discord username. We'll delete it from Rok within 30 days,
          and it then drops out of the backups within about 32 more days.
        </p>
      </LegalSection>

      <LegalSection title="Age">
        <p>You must be old enough to use Discord: at least 13, or older where your local law requires it.</p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>If this policy changes, we'll update this page and the date at the top.</p>
      </LegalSection>
    </LegalPage>
  );
}
