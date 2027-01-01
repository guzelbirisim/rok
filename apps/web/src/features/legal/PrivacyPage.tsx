import { Trans, useLingui } from '@lingui/react/macro';
import { TELEMETRY_TOPICS, type TelemetryTopic } from '@rok/shared';
import type { ReactNode } from 'react';
import { Email, LegalPage, LegalSection } from './LegalPage';

/** The topics the app sends notes about (`TELEMETRY_TOPICS`). */
const SENT_TOPICS = new Set<TelemetryTopic>(Object.values(TELEMETRY_TOPICS));

export function PrivacyPage() {
  const { t } = useLingui();
  return (
    <LegalPage
      title={t`Privacy Policy`}
      intro={t`Rok keeps only what it needs to run your games, quests and lessons. No ads, no selling, and nothing that follows you as a person.`}
    >
      <LegalSection title={t`Who we are`}>
        <p>
          <Trans>
            Rok is a free hobby chess app for Discord and the web. It is run by its developer as a hobby, not by a company. Questions? Email{' '}
            <Email />.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`What we collect and why`}>
        <ul>
          <li>
            <Trans>
              <strong>Your Discord account.</strong> When you sign in with Discord we get your Discord user id, username, display name and
              avatar. On the website we ask Discord for the <code>identify</code> permission only. Inside Discord the Activity also asks for{' '}
              <code>rpc.activities.write</code>, which lets Rok show what you're playing in your Discord status. We never see your email or
              password.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Where you open Rok in Discord.</strong> The Discord server and channel ids, so friends in the same channel share a
              room, and for server leaderboards, server tournaments and the Daily quest posts.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>The Discord server or group where Rok is used.</strong> Its id, name, member count and language, for running and
              improving Rok.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Your games.</strong> Players, moves, move times, results and the server a game was played in, and for games against
              the computer, how many hints and takebacks you used. Anyone with a game's link can view it, and your profile page shows your
              name, avatar and games. Your estimated rating is worked out from these games and only you see it.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Ratings.</strong> Your Bullet, Blitz and Rapid ratings from rated games, overall and in each Discord server you play
              in, and how each game changed them, plus the starting level you picked. They show on your profile, on the leaderboard and next
              to your name in rated games. Settings can hide you from the leaderboards.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Discord friends, if you share them.</strong> Only when you open Friends and say yes, Discord gives this page your
              friends list (the <code>relationships.read</code> permission). Rok never saves it. To find friends who play Rok, the page
              sends our server short codes that thousands of accounts share, and the ids of friends who do play Rok, to show who's online.
              We don't try to work out who your other friends are. The codes and ids are never saved: they stay in memory for about a day,
              only to limit how many people one account can look up.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Whether you're online.</strong> While Rok is open, people on your Friends page, people who have you on theirs and
              visitors of your profile can see that you're online or in a game. It's kept in memory only, and Settings can turn it off.
              Everyone sees how many people are online, as a number.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Your choices about other players.</strong> Whether you show on leaderboards, show when you're online and take
              challenges from outside your room, so they hold on every device.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Find an opponent.</strong> While you search, your name, avatar and ratings are kept in memory and shown to the player
              we find. Afterwards we keep only how long searches took and how they and their games ended, without who it was, for 90 days.
              If you turn on opponent alerts, we keep that choice, your language, and when and how many you got that day. Alerts never say
              who is looking.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Blocks, reports, warnings and suspensions.</strong> Who you blocked, and reports you send or that are about you: who,
              the reason picked, the game and when. Only the people who run Rok see reports, and the reported player isn't told who sent
              them. Reports are deleted 180 days after they were dealt with. If you get a warning, we keep its reason and when for a year.
              If an account is suspended, we keep the reason and until when.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Reactions.</strong> Emojis and stickers you send in a game go live to the people in it and aren't saved.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Daily quest.</strong> Your attempts and practice runs, moves, stars and streaks. If you turn on streak reminders, that
              choice, your language and the day of the last one.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Learn.</strong> Your lesson, puzzle and drill progress, your opening repertoire and review schedule, and training
              plans.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Tournaments</strong> you host or join, with pairings and results. If you turn on Open Arena reminders, that choice,
              your language and which arena the last one was for.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Achievements and cosmetics.</strong> What you unlocked and what you picked to use, like a sticker pack.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>chess.com, if you link it.</strong> The chess.com username you enter, plus public data we then fetch from chess.com's
              public API: your public profile stats and public game archives, and any games you import.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Access records.</strong> For security and to fix problems, the web server in front of Rok keeps a record of each
              request: your IP address, the time, the address asked for and your browser details. These records are deleted automatically
              after 72 hours at most.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>App logs.</strong> Rok's own server logs which address was asked for, and errors, without your IP address. The central
              log copy is deleted after 72 hours, and the server's own log files are overwritten as they fill up.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Whether you're in Rok's Discord server.</strong> When you're signed in, Rok asks Discord whether you're in its
              community server, only to stop showing you the invite to it. The answer is kept in memory for a few minutes and never saved.
            </Trans>
          </li>
        </ul>
      </LegalSection>

      <LegalSection title={t`Usage data`}>
        <p>
          <Trans>
            To fix bugs and see what people enjoy, the app sends our own server small anonymous notes about how it's used. They go to the
            same address as the app itself. No outside analytics service sees them, and no cookies are used.
          </Trans>
        </p>
        <p>
          <Trans>Every note says:</Trans>
        </p>
        <ul>
          <li>
            <Trans>what happened and when;</Trans>
          </li>
          <li>
            <Trans>
              a random id for this visit, so notes from one visit can be read together. It lives only in memory, is new every time you open
              Rok, and is never linked to your account;
            </Trans>
          </li>
          <li>
            <Trans>the app version, and whether it runs in Discord or on the website;</Trans>
          </li>
          <li>
            <Trans>Discord desktop or mobile inside Discord, or your browser family (like Chrome or Firefox) on the website;</Trans>
          </li>
          <li>
            <Trans>the layout (full view, picture-in-picture or grid) and the window size, rounded to 40 pixels;</Trans>
          </li>
          <li>
            <Trans>your language (just "en", not your region) and whether you asked your device for reduced motion;</Trans>
          </li>
          <li>
            <Trans>whether Rok opened normally, from a shared link, or from a Play now! button.</Trans>
          </li>
        </ul>
        <p>
          <Trans>And what the note is about:</Trans>
        </p>
        <UsageTopics />
        <p>
          <Trans>
            These notes never contain your Discord id, name or avatar, server, channel or message ids, your chess.com username, your IP
            address, or anything you type. Numbers like game length are rounded into ranges.
          </Trans>
        </p>
        <p>
          <Trans>
            When the notes are stored, they are kept for up to 90 days. Totals worked out from them (like how many games were played per
            mode) are just numbers and may be kept longer.
          </Trans>
        </p>
        <p>
          <Trans>
            Don't want to share? Turn off <strong>Share anonymous usage data</strong> in Settings and this device stops sending them. We may
            still count things from the data we already keep to run Rok, like games per mode or active servers per day. Those leave our
            database only as totals.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Surveys and experiments`}>
        <p>
          <Trans>
            Sometimes we try two versions of a small design choice, like where the clocks sit, to see which works better. Each room (one
            Discord Activity, or one website room) gets one version, so everyone playing together sees the same screen. Only looks and words
            change, never the rules, clocks, matchmaking, ratings or scores. If you pick something yourself in Settings, your choice wins.
          </Trans>
        </p>
        <p>
          <Trans>
            The usage notes above also say which version your room got, like "clocks on the board". That label is the same for everyone in
            the room and says nothing about you.
          </Trans>
        </p>
        <p>
          <Trans>
            Now and then, after a game or a lesson, Rok may ask one quick question with a few fixed answers, like "How did that game feel?".
            There's no text box. Only the answer you tap goes out, as an anonymous usage note, never with your name or id. Close it and we
            only note that it was closed. A device gets at most one question a week (the time of the last one is saved as{' '}
            <code>chessdc.survey.asked</code>), and none at all while <strong>Share anonymous usage data</strong> is off.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`What stays in your browser`}>
        <p>
          <Trans>Some things are saved only on your device, in your browser's local storage:</Trans>
        </p>
        <ul>
          <li>
            <Trans>
              <code>chessdc.token</code>: your sign-in token. It expires after 30 days, and signing out removes it.
            </Trans>
          </li>
          <li>
            <Trans>
              <code>chessdc.settings</code>: board, pieces, sounds, tips and usage data settings. These stay on your device.
            </Trans>
          </li>
          <li>
            <Trans>
              <code>chessdc.recentReactions</code> and <code>chessdc.reactionAim</code>: the emojis and stickers you used last, and whether
              you pick a spot before sending one.
            </Trans>
          </li>
          <li>
            <Trans>
              Games against the computer and coach training in progress (<code>chessdc.computer.*</code>, <code>chessdc.learn.*</code>),
              cached game reviews (<code>chessdc.review.*</code>), small choices like <code>chessdc.simul.autoJump</code>, and the last
              What's new note you saw (<code>rok.whatsNewSeen</code>).
            </Trans>
          </li>
          <li>
            <Trans>
              <code>rok.discordFriends</code>: that you chose to share your Discord friends, so Rok asks Discord for them when it starts.
              Not the friends themselves.
            </Trans>
          </li>
          <li>
            <Trans>
              <code>chessdc.communityCard</code>: when you last closed the invite to Rok's Discord server or tapped Join, and which days it
              was shown, so it doesn't keep coming back.
            </Trans>
          </li>
        </ul>
        <p>
          <Trans>
            A few technical notes, like the page to reopen after an update, stay in your browser's session storage and are gone when you
            close the tab.
          </Trans>
        </p>
        <p>
          <Trans>
            We use two short-lived cookies, only while you sign in on the website. Both are HttpOnly and sent only to our sign-in addresses:{' '}
            <code>rok_oauth</code> (10 minutes, stops someone else finishing your sign-in) and <code>rok_handoff</code> (1 minute, passes
            your sign-in back to the page safely). We don't use a session cookie, and inside Discord no cookies are set.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`What Rok posts in Discord`}>
        <p>
          <Trans>
            When you start the Daily quest in a Discord chat, Rok may say there that you played, without your result. Once a day, when
            someone opens Rok there, it may post yesterday's results. These show players' display names and may mention players. When you
            use <code>/share</code>, Rok posts your Daily quest result in that chat with your display name and a picture of your own result,
            and counts you among that chat's players on its Daily quest posts. <code>/status</code> only shows you what Rok already has.
            When you share a recap or a game, you pick the chats in Discord's own share window; Rok uploads the picture to Discord for you
            and doesn't keep your Discord sign-in. If you turn on streak reminders in Settings, Rok sends you a direct message before your
            streak ends, until you turn them off. Open Arena reminders and opponent alerts work the same way.
          </Trans>
        </p>
        <p>
          <Trans>
            When someone who manages a server uses <code>/arena-results</code>, Rok posts each Open Arena's results in that channel: the
            names and points of the top three and of the server's best player. We keep the server, the channel and its language until it's
            turned off. Players who chose not to show on leaderboards are left out.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`What we don't do`}>
        <ul>
          <li>
            <Trans>No ads.</Trans>
          </li>
          <li>
            <Trans>We don't sell your personal data or share it with anyone for their own use.</Trans>
          </li>
          <li>
            <Trans>No outside analytics or tracking scripts. Our own anonymous usage data is described above.</Trans>
          </li>
          <li>
            <Trans>The chess engine (Stockfish) runs in your browser or on our own server.</Trans>
          </li>
        </ul>
      </LegalSection>

      <LegalSection title={t`Other services`}>
        <ul>
          <li>
            <Trans>
              <strong>Discord</strong>: sign-in, the Activity, avatars, your friends list if you share it, the messages Rok sends as replies
              when someone opens it, and pictures you choose to share. Discord's own privacy policy covers what Discord does.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>chess.com</strong>: only if you link an account. We read its public API with the username you gave.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Endgame tablebase</strong>: this is off right now. If we turn it on, our server will look up board positions for some
              endgame lessons in a public tablebase (Lichess). Only the position is sent, nothing about you.
            </Trans>
          </li>
          <li>
            <Trans>
              <strong>Backup storage</strong>: an encrypted copy of our database is kept with a cloud storage provider in the EU (Backblaze
              B2). They store it but can't read it.
            </Trans>
          </li>
          <li>
            <Trans>Puzzle and opening data come from public datasets. They contain no personal data.</Trans>
          </li>
        </ul>
      </LegalSection>

      <LegalSection title={t`Where and how long`}>
        <p>
          <Trans>Your data is stored on our own servers. We keep it while you use Rok.</Trans>
        </p>
        <p>
          <Trans>
            We make an encrypted backup every day. The copy on our server is kept for 7 days, and the copy in backup storage for up to about
            32 days. Backups can't be changed one record at a time, so they are deleted as a whole when they expire.
          </Trans>
        </p>
        <p>
          <Trans>
            Want a copy of your data, or want it deleted? Email <Email /> with your Discord username. We'll delete it from Rok within 30
            days, and it then drops out of the backups within about 32 more days.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Age`}>
        <p>
          <Trans>You must be old enough to use Discord: at least 13, or older where your local law requires it.</Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Changes`}>
        <p>
          <Trans>If this policy changes, we'll update this page and the date at the top.</Trans>
        </p>
      </LegalSection>
    </LegalPage>
  );
}

/** One line per usage-data topic, in this order; surveys have their own section. */
function UsageTopics() {
  const lines: Record<Exclude<TelemetryTopic, 'surveys'>, ReactNode> = {
    screens: (
      <Trans>
        which screens you open (like "a lesson page", never which game or person), how long you stay and how many taps you make there
        (counts only, plus the kind of thing when you tap one spot fast again and again), how long the app was open or hidden, how far a
        game was when you hid or closed the app and whether it was slow or lost its connection just before, and when you switch to full
        screen;
      </Trans>
    ),
    performance: (
      <Trans>
        how fast it loads and responds, connection drops, and errors (the kind of error, its message with numbers, ids and links removed,
        and the code location);
      </Trans>
    ),
    games: (
      <Trans>
        modes and game settings you pick (Chaos ones too), searches for an opponent, whether you shared your Discord friends (never who they
        are), challenges, tables, simuls, rematches, gifts of time and watching all games, and how games end: the mode, the reason, your
        result, and the rough length;
      </Trans>
    ),
    reactions: <Trans>reactions you send in a game: which emoji or sticker, and whether you dropped it on a square;</Trans>,
    quest: (
      <Trans>
        Daily quest starts and results (won or lost, and a rough move count), and when you share a quest recap or open the quest from a Play
        now! button;
      </Trans>
    ),
    learning: <Trans>lessons, puzzles, drills and opening courses you play, with stars or a rough score;</Trans>,
    progress: <Trans>achievements you unlock and the cosmetics you pick, like a sticker pack;</Trans>,
    community: <Trans>where the invite to Rok's Discord server showed, and whether you tapped Join or closed it;</Trans>,
    help: (
      <Trans>
        which help buttons and words you open and on which screen, tips you close, and settings you change, with the screen you came from
        and the last sound or effect just before.
      </Trans>
    ),
  };
  return (
    <ul>
      {(Object.entries(lines) as [TelemetryTopic, ReactNode][])
        .filter(([topic]) => SENT_TOPICS.has(topic))
        .map(([topic, line]) => (
          <li key={topic}>{line}</li>
        ))}
    </ul>
  );
}
