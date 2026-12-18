import { createFileRoute, Link } from '@tanstack/react-router';

import {
  buildLegalHead,
  LegalContactLink,
  LegalPage,
  LegalPageClause,
} from '#/features/legal/components/legal-page';

export const Route = createFileRoute('/terms')({
  head: () =>
    buildLegalHead(
      'Terms of Service',
      'The rules for using Mado: your content stays yours, what you may not do, and the limits of what we promise.',
      '/terms',
    ),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updatedAt="29 November 2026">
      <LegalPageClause title="Agreement">
        <p>
          These terms are an agreement between you and the independent developer
          who makes and runs Mado (“we”, “us”). By using Mado on the web or on
          your Mac, you agree to them. If you don’t agree, please don’t use
          Mado.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Your content stays yours">
        <p>
          You own everything you save in Mado. We don’t claim any rights to it.
          If you turn on sync, you let us store and copy your library records
          only so we can show them on your devices.
        </p>
        <p>
          Things you save may belong to other people. You are responsible for
          having the right to save and use them. Mado is for collecting
          references and inspiration, not for sharing other people’s work as
          your own.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Your account">
        <p>
          Accounts are optional. If you make one, keep your sign-in safe, and
          tell us if you think someone else is using it. You are responsible for
          what happens in your account.
        </p>
      </LegalPageClause>

      <LegalPageClause title="What you may not do">
        <ul>
          <li>Break the law, or help someone else break it, with Mado.</li>
          <li>Save or sync content that is illegal or harms others.</li>
          <li>
            Attack, overload, or try to get around the limits of our server, for
            example by sending spam through the feedback form.
          </li>
          <li>Try to get into another person’s account or data.</li>
        </ul>
        <p>
          If you do these things, we may stop your account or block your access.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Back up your library">
        <p>
          Your library is stored on your device, so it can be lost if your
          browser data is cleared or your device breaks. Export your library
          from Settings to keep a copy. We can’t bring back data we never had.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Changes to Mado">
        <p>
          Mado is free today and is still growing. We may add, change, or remove
          features, and we may add paid features later. We will never charge you
          without asking first. If we ever shut down the service, we will give
          you time to export your data.
        </p>
      </LegalPageClause>

      <LegalPageClause title="No warranty">
        <p>
          Mado is provided “as is”, without any promise that it will always
          work, be free of errors, or keep your data safe. Use it at your own
          risk.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Limit of liability">
        <p>
          As far as the law allows, we are not responsible for any lost data,
          lost profits, or other indirect damage that comes from using Mado. Our
          total responsibility to you is limited to what you paid us for Mado in
          the 12 months before your claim. Some places don’t allow these limits,
          so they may not apply to you.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Privacy">
        <p>
          Our{' '}
          <Link to="/privacy" className="underline">
            Privacy Policy
          </Link>{' '}
          explains what data we collect and how we use it.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Changes to these terms">
        <p>
          We may update these terms. When we do, we change the date at the top.
          For big changes, we will tell signed-in users before they take effect.
          If you keep using Mado after that, you agree to the new terms.
        </p>
      </LegalPageClause>

      <LegalPageClause title="Contact">
        <p>
          Questions about these terms? Email <LegalContactLink />.
        </p>
      </LegalPageClause>
    </LegalPage>
  );
}
