import type { Metadata } from 'next'
import LegalPage, { LegalContact, LegalSection } from '@/components/legal/LegalPage'
import { legalConfig } from '@/lib/legal'

export const metadata: Metadata = {
  title: `Terms of Service | ${legalConfig.operatorName}`,
  description: `Terms governing business use of ${legalConfig.operatorName}.`,
}

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      summary="These terms govern access to the pilot platform and its AI-assisted WhatsApp inbox, lead-management, automation, and business-configuration features."
    >
      <LegalSection title="1. Agreement and eligibility">
        <p>By creating an account, requesting activation, or using the service, you agree to these terms and the Privacy Policy. You must be legally able to enter this agreement and authorized to act for the business connected to the account.</p>
      </LegalSection>

      <LegalSection title="2. The service">
        <p>The service helps businesses configure an assistant using their approved information, exchange WhatsApp messages, capture and manage leads, track message status, and hand conversations to staff. Features may change during the pilot as reliability and customer needs are validated.</p>
        <p>The service does not guarantee sales, bookings, response accuracy, uninterrupted delivery, or approval by Meta or any third-party provider.</p>
      </LegalSection>

      <LegalSection title="3. Accounts and access">
        <p>You must provide accurate account information, protect credentials, limit staff access, and notify us promptly of suspected unauthorized access. You are responsible for activity performed through your account unless caused by our failure to use reasonable security measures.</p>
      </LegalSection>

      <LegalSection title="4. Business and messaging responsibilities">
        <ul className="list-disc space-y-2 pl-6">
          <li>Provide accurate, lawful, and current business information and review assistant behavior before live use.</li>
          <li>Obtain customer consent and follow WhatsApp Business, Meta, marketing, privacy, consumer-protection, and industry-specific rules.</li>
          <li>Use approved message templates where required and honor opt-outs or requests to stop messaging.</li>
          <li>Maintain human oversight and promptly handle escalated, disputed, urgent, or high-impact conversations.</li>
          <li>Do not submit data or content you lack permission to process.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. AI limitations and high-risk use">
        <p>AI-generated responses may be inaccurate, incomplete, delayed, or unsuitable. You must review important configurations and outcomes. The service may not be used as a substitute for professional judgment or as the sole basis for medical diagnosis, treatment decisions, emergencies, legal advice, lending, employment, insurance, or other decisions with significant effects on a person.</p>
        <p>Clinics and other regulated businesses are responsible for professional supervision, informed consent, recordkeeping, and any regulatory approval required for their use.</p>
      </LegalSection>

      <LegalSection title="6. Acceptable use">
        <p>You may not use the service for unlawful, deceptive, harassing, discriminatory, exploitative, or dangerous activity; malware or security attacks; unsolicited bulk messaging; impersonation; infringement; evasion of platform restrictions; or collection of unnecessary sensitive data. You may not reverse engineer, overload, resell without permission, or interfere with the service.</p>
      </LegalSection>

      <LegalSection title="7. Customer content and privacy">
        <p>You retain ownership of content and business data you submit. You grant us a limited right to host, process, transmit, back up, and display that content only to operate, secure, support, and improve the service. Our handling of personal information is described in the Privacy Policy.</p>
        <p>You are responsible for your own customer-facing privacy notice and lawful processing instructions. We may suspend processing that we reasonably believe violates law, these terms, or another person’s rights.</p>
      </LegalSection>

      <LegalSection title="8. Third-party services">
        <p>The service depends on providers such as Meta/WhatsApp, AI providers, database and Redis hosts, hosting platforms, and monitoring services. Their terms, availability, pricing, review processes, and technical limits may affect the service. You are responsible for third-party accounts or credentials that you supply.</p>
      </LegalSection>

      <LegalSection title="9. Pilot plans and payment">
        <p>Pilot pricing, usage limits, billing periods, and included support are shown in the dashboard or agreed directly. Manual bank or Raast payments are activated only after the website owner matches the sender, amount, time, transaction reference, and receipt evidence against funds actually received. A screenshot alone is not proof that funds settled. You are responsible for applicable taxes and accurate payment information.</p>
        <p>Refund, cancellation, renewal, and plan-change arrangements follow the offer shown at purchase or the written pilot agreement. We will not silently charge a card or bank account because the current pilot has no automated payment gateway.</p>
      </LegalSection>

      <LegalSection title="10. Availability, changes, and suspension">
        <p>We aim to operate the service reliably but do not promise uninterrupted or error-free access. Maintenance, security incidents, provider outages, beta features, or events outside reasonable control may interrupt service. We may restrict or suspend access to protect users, comply with law, prevent abuse, address non-payment, or reduce immediate security risk.</p>
      </LegalSection>

      <LegalSection title="11. Intellectual property">
        <p>The platform, software, interface, documentation, and branding remain owned by the service operator or its licensors. These terms give you a limited, non-exclusive, non-transferable right to use the service for your internal business operations during an active plan.</p>
      </LegalSection>

      <LegalSection title="12. Disclaimers and liability">
        <p>To the extent permitted by law, the service is provided “as available” without implied guarantees beyond those that cannot legally be excluded. We are not responsible for business decisions, customer promises, professional advice, third-party platform actions, or content configured or sent by your business.</p>
        <p>To the extent permitted by law, neither party is liable for indirect, special, incidental, punitive, or consequential loss, including lost profits or data. Any aggregate liability of the service operator relating to the service is limited to fees paid for the affected service during the three months before the event giving rise to the claim. These limits do not apply where applicable law forbids them or to fraud, wilful misconduct, or liability that cannot be limited.</p>
      </LegalSection>

      <LegalSection title="13. Ending the service">
        <p>You may stop using the service and request account closure. We may terminate or decline renewal for material breach, unlawful use, unresolved security risk, non-payment, or discontinuation of the pilot. Provisions that logically continue—such as payment obligations, ownership, confidentiality, disclaimers, and liability limits—survive termination.</p>
      </LegalSection>

      <LegalSection title="14. Governing terms and contact">
        <p>{legalConfig.jurisdiction
          ? `These terms are governed by the laws of ${legalConfig.jurisdiction}, except where mandatory consumer or data-protection law requires otherwise.`
          : 'The governing law and dispute forum will be stated in the applicable pilot or service agreement, except where mandatory law requires otherwise.'}</p>
        <p>If one provision is unenforceable, the rest remains effective. A failure to enforce a provision is not a waiver. We may update these terms for legal, security, or service changes and will identify material revisions by changing the effective date.</p>
        <p>Questions about these terms can be sent to <LegalContact />.</p>
      </LegalSection>
    </LegalPage>
  )
}
