export const legalConfig = {
  operatorName: process.env.LEGAL_OPERATOR_NAME?.trim() || 'WhatsApp Assistant',
  contactEmail: process.env.LEGAL_CONTACT_EMAIL?.trim() || '',
  jurisdiction: process.env.LEGAL_JURISDICTION?.trim() || '',
  effectiveDate: 'August 21, 2026',
}
