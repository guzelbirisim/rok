import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { Email, LegalPage, LegalSection } from './LegalPage';

export function TermsPage() {
  const { t } = useLingui();
  return (
    <LegalPage
      title={t`Terms of Service`}
      intro={t`The short version: Rok is free, play fair, be kind, and know that it's a hobby project.`}
    >
      <LegalSection title={t`A free hobby service`}>
        <p>
          <Trans>
            Rok is a free chess app for Discord and the web, run by one developer as a hobby. It's provided as is, without any warranty.
            Things may break, change or stop at any time, and we may change or shut down Rok whenever we need to.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Your account`}>
        <p>
          <Trans>
            You sign in with your Discord account, so Discord's Terms of Service and Community Guidelines apply to you here too. Keep your
            account safe; what happens on it is your responsibility.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Play fair and be kind`}>
        <ul>
          <li>
            <Trans>
              No engines or outside help in games against other people. Against the computer, in the Daily quest's bot game and in Learn,
              use whatever helps you learn.
            </Trans>
          </li>
          <li>
            <Trans>No harassment, hate or spam toward other players.</Trans>
          </li>
          <li>
            <Trans>Don't abuse bugs or try to break Rok. If you find a bug, tell us.</Trans>
          </li>
        </ul>
        <p>
          <Trans>We may remove anyone's access if they abuse Rok or other players.</Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`What you post`}>
        <p>
          <Trans>
            Anything you put into Rok, like your name, a tournament name or a game you share, must be yours to post. We can remove anything
            that breaks these rules.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Credits`}>
        <p>
          <Trans>
            Rok uses other people's great work: the Stockfish engine (GPL-3.0, credited where it runs), Lichess puzzle and opening data
            (CC0), plus open-licensed fonts, pieces and illustrations. Each belongs to its authors under its own license.
          </Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Liability`}>
        <p>
          <Trans>As far as the law allows, we're not liable for any loss or damage from using Rok, or from not being able to use it.</Trans>
        </p>
      </LegalSection>

      <LegalSection title={t`Changes and contact`}>
        <p>
          <Trans>
            If these terms change, we'll update this page and the date at the top. Using Rok after that means you accept the new terms. See
            also our <Link to="/privacy">Privacy Policy</Link>. Questions? Email <Email />.
          </Trans>
        </p>
      </LegalSection>
    </LegalPage>
  );
}
