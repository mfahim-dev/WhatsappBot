import type { Metadata } from 'next'
import LegalPage, { LegalContact, LegalSection } from '@/components/legal/LegalPage'
import { legalConfig } from '@/lib/legal'

export const metadata: Metadata = {
  title: `Privacy Policy | ${legalConfig.operatorName}`,
  description: `How ${legalConfig.operatorName} collects, uses, stores, and shares personal information.`,
}

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      summary="This policy explains how information is handled when businesses use the platform to manage AI-assisted WhatsApp conversations, leads, bookings, and customer support."
    >
      <LegalSection title="1. Who this policy applies to">
        <p>{legalConfig.operatorName} operates the platform. For business account information and website use, we decide why and how that information is processed. For customer conversations handled on behalf of a subscribed business, that business normally decides the purpose of processing and we act as its service provider.</p>
        <p>Each business must provide its own customers with any privacy notice and obtain any consent required for its industry and location.</p>
      </LegalSection>

      <LegalSection title="2. Information we collect">
        <ul className="list-disc space-y-2 pl-6">
          <li>Account information, such as name, email address, phone number, role, and login-security data.</li>
          <li>Business configuration, including services, products, prices, FAQs, policies, locations, hours, assistant instructions, and team settings.</li>
          <li>WhatsApp customer data, including names or profile names, phone numbers, message content, message identifiers, delivery status, and conversation timestamps.</li>
          <li>Lead and workflow data, such as requested services, booking preferences, pipeline status, and staff notes.</li>
          <li>Integration credentials and identifiers. WhatsApp access tokens are encrypted at rest.</li>
          <li>Plan, usage, invoice, and manual-payment evidence, including sender name, payment time, transaction reference, exact amount, and an optional or required receipt image for manual verification.</li>
          <li>Technical and security data, such as request identifiers, IP-derived service logs, browser or device information supplied to service providers, error reports, and performance measurements.</li>
        </ul>
      </LegalSection>
      <LegalSection title="Manual payment evidence">
        <p>Receipt images are encrypted private verification evidence available only to authorized platform administrators. They are not included in ordinary tenant or payment-list responses. Never upload bank passwords, PINs, one-time codes, complete card numbers, identity documents, or unrelated account history.</p>
        <p>Payment evidence is used to match a transfer against our receiving account and maintain an audit trail. It should be retained only as long as reasonably necessary for payment, dispute, accounting, fraud-prevention, and legal obligations.</p>
      </LegalSection>

      <LegalSection title="3. How we use information">
        <p>We use information to provide and secure accounts; deliver and route WhatsApp messages; generate business-grounded assistant replies; create and manage leads; support human takeover; operate billing; diagnose failures; prevent abuse; improve reliability; and meet legal obligations.</p>
        <p>We do not sell personal information. We do not use customer conversations to advertise unrelated products.</p>
      </LegalSection>

      <LegalSection title="4. AI and automated processing">
        <p>When live AI is enabled, relevant conversation history and business-approved instructions may be sent to the configured AI provider to draft a response. The platform can also use deterministic preview logic when no live AI key is configured.</p>
        <p>AI output can be incomplete or incorrect. Businesses must configure escalation rules and use human review for medical, safety, legal, financial, or other high-impact decisions. The service is not an emergency or diagnostic system.</p>
      </LegalSection>

      <LegalSection title="5. When information is shared">
        <p>Information is shared only as needed with the subscribed business and its authorized staff, and with infrastructure or integration providers used to operate the service. These may include Meta/WhatsApp for messaging, Anthropic when live AI is enabled, PostgreSQL and Redis hosting providers, application hosting providers, error-monitoring providers such as Sentry, and professional advisers where necessary.</p>
        <p>We may also disclose information to comply with law, protect people or the service, investigate fraud or abuse, or as part of a business reorganization subject to appropriate protections.</p>
      </LegalSection>

      <LegalSection title="6. International processing">
        <p>Service providers may process information in countries other than the user’s country. Where required, we use contractual and technical safeguards appropriate to the transfer. Businesses remain responsible for checking any industry-specific data-localization requirements before enabling the service.</p>
      </LegalSection>

      <LegalSection title="7. Retention and deletion">
        <p>We retain account and business data while the account is active and for a reasonable period afterward when needed for security, disputes, accounting, or legal compliance. Conversation and lead data is retained according to the business relationship and deletion settings. Operational logs and error reports are retained for limited diagnostic and security periods.</p>
        <p>Encrypted backups are rotated according to the configured backup-retention schedule. Deletion from live systems may therefore take additional time to age out of protected backups, which are used only for disaster recovery.</p>
      </LegalSection>

      <LegalSection title="8. Security">
        <p>We use measures designed to protect information, including encrypted transport, restricted access, secure authentication cookies, rate limiting, encrypted WhatsApp tokens, dependency health checks, audit records, and encrypted database backups. No system is completely secure, so businesses should grant only necessary access and promptly report suspected compromise.</p>
      </LegalSection>

      <LegalSection title="9. Sensitive data and children">
        <p>Businesses must not use the platform to collect unnecessary health, biometric, government-identity, payment-card, or other highly sensitive information. Clinics must avoid diagnosis through the assistant and establish a safe human-escalation process. The platform is intended for business use and is not directed to children.</p>
      </LegalSection>

      <LegalSection title="10. Your choices and rights">
        <p>Depending on location, a person may have rights to access, correct, delete, restrict, or obtain a copy of personal information, or object to certain processing. Customers should first contact the business they messaged because that business controls the conversation. Business-account users may contact us using the details below.</p>
      </LegalSection>

      <LegalSection title="11. Contact and policy changes">
        <p>For privacy questions or requests, contact <LegalContact />. We may update this policy as the service changes. Material updates will be identified by a revised effective date and, when appropriate, an account notice.</p>
      </LegalSection>
    </LegalPage>
  )
}
