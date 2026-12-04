import { Link } from '@tanstack/react-router';
import { Email, LegalPage, LegalSection } from './LegalPage';

export function TermsPage() {
  return (
    <LegalPage title="Terms of Service" intro="The short version: Rok is free, play fair, be kind, and know that it's a hobby project.">
      <LegalSection title="A free hobby service">
        <p>
          Rok is a free chess app for Discord and the web, run by one developer as a hobby. It's provided as is, without any warranty.
          Things may break, change or stop at any time, and we may change or shut down Rok whenever we need to.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <p>
          You sign in with your Discord account, so Discord's Terms of Service and Community Guidelines apply to you here too. Keep your
          account safe; what happens on it is your responsibility.
        </p>
      </LegalSection>

      <LegalSection title="Play fair and be kind">
        <ul>
          <li>
            No engines or outside help in games against other people. Against the computer, in the Daily quest's bot game and in Learn, use
            whatever helps you learn.
          </li>
          <li>No harassment, hate or spam toward other players.</li>
          <li>Don't abuse bugs or try to break Rok. If you find a bug, tell us.</li>
        </ul>
        <p>We may remove anyone's access if they abuse Rok or other players.</p>
      </LegalSection>

      <LegalSection title="What you post">
        <p>
          Anything you put into Rok, like your name, a tournament name or a game you share, must be yours to post. We can remove anything
          that breaks these rules.
        </p>
      </LegalSection>

      <LegalSection title="Credits">
        <p>
          Rok uses other people's great work: the Stockfish engine (GPL-3.0, credited where it runs), Lichess puzzle and opening data (CC0),
          plus open-licensed fonts, pieces and illustrations. Each belongs to its authors under its own license.
        </p>
      </LegalSection>

      <LegalSection title="Liability">
        <p>As far as the law allows, we're not liable for any loss or damage from using Rok, or from not being able to use it.</p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          If these terms change, we'll update this page and the date at the top. Using Rok after that means you accept the new terms. See
          also our <Link to="/privacy">Privacy Policy</Link>. Questions? Email <Email />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
