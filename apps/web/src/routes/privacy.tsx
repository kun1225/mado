import { createFileRoute } from '@tanstack/react-router';

import {
  buildLegalHead,
  LegalContactLink,
  LegalPage,
  LegalPageClause,
} from '#/features/legal/components/legal-page';

export const Route = createFileRoute('/privacy')({
  head: () =>
    buildLegalHead(
      'Privacy Policy',
      'What Mado keeps on your device, what it sends to our server, and how to get your data deleted.',
      '/privacy',
    ),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updatedAt="29 November 2026">
      <LegalPageClause title="The short version">
        <p>
          Mado is a design library made and run by one independent developer
          (“we”, “us”). Your library lives on your device. We don’t sell your
          data, we don’t show ads, and we don’t use analytics or tracking tools.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Your library stays on your device">
        <p>
          The images, videos, websites, collections and tags you save are stored
          in your browser (IndexedDB and the browser’s private file storage), or
          in your library folder if you use the Mac app. We can’t see them. If
          you clear your browser’s site data, they are gone, so export your
          library to keep a copy.
        </p>
      </LegalPageClause>

      <LegalPageClause title="What we receive">
        <p>Some features need our server. This is all we get:</p>
        <ul>
          <li>
            <strong>Website previews.</strong> When you save a website, we fetch
            that page on our server to read its title, description and preview
            image, because browsers can’t do this directly. We don’t store the
            address or the result.
          </li>
          <li>
            <strong>Feedback.</strong> When you send feedback, we store your
            message, your email address, the time, and a one-way scrambled code
            of your IP address. We use the code only to stop spam (at most 5
            messages an hour), and we can’t turn it back into your IP address.
          </li>
          <li>
            <strong>An account, if you make one.</strong> Accounts are optional.
            If you sign in, we store your name, email address and profile
            picture (from Google, if you sign in with Google). For each sign-in
            session, we store your IP address and browser name so the session
            stays safe.
          </li>
          <li>
            <strong>Sync, if it is on for you.</strong> When you are signed in
            and sync is on, we store the details of each saved item (such as its
            name, link, collections and tags) so the same library shows on all
            your devices. Image and video files are not uploaded yet. When they
            are, we will update this page first.
          </li>
          <li>
            <strong>Server logs.</strong> Like every website, our hosting
            provider keeps short-lived logs of requests (such as IP address,
            time and page) to keep the service running and to fix errors.
          </li>
        </ul>
      </LegalPageClause>

      <LegalPageClause title="Cookies and local storage">
        <p>
          If you sign in, we set one cookie to keep you signed in. We also save
          your look choices, such as dark mode, in your browser. We use no
          advertising or tracking cookies.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Services we use">
        <p>
          We share data only with services that help us run Mado, and only what
          they need:
        </p>
        <ul>
          <li>Cloudflare, which hosts the website and our server.</li>
          <li>
            A managed Postgres database, which stores accounts, synced records
            and feedback.
          </li>
          <li>
            Google, if you sign in with Google, and Google Fonts, which loads
            the fonts on this site.
          </li>
          <li>An email provider, if we send you a sign-in email.</li>
        </ul>
        <p>
          These services may process data in countries other than yours. We may
          also share data if the law requires it.
        </p>
      </LegalPageClause>

      <LegalPageClause title="How long we keep it">
        <p>
          We keep your account and synced records until you ask us to delete
          them. We keep feedback for as long as it helps us improve Mado.
          Sign-in sessions end when they expire or when you sign out.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Your choices">
        <p>
          You can use Mado without an account. You can export your library at
          any time from Settings. You can ask us to see, fix, or delete any data
          we hold about you, including your whole account, by emailing{' '}
          <LegalContactLink />. We reply within 30 days.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Children">
        <p>
          Mado is not made for children under 13, and we don’t knowingly collect
          their data. If you think a child has given us data, email us and we
          will delete it.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Changes">
        <p>
          When Mado changes what it collects, we update this page and the date
          at the top. For big changes, we will tell signed-in users before they
          take effect.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Contact">
        <p>
          Questions about your privacy? Email <LegalContactLink />.
        </p>
      </LegalPageClause>
    </LegalPage>
  );
}
