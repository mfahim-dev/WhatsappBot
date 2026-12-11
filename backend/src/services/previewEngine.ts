export type PreviewLanguage = 'english' | 'urdu' | 'roman_urdu';
export type PreviewIntent = 'urgent' | 'medical_advice' | 'handoff' | 'booking' | 'hours' | 'location' | 'knowledge' | 'unknown';

export type PreviewBusiness = {
  name: string;
  industry: string;
  language: string;
  address: string | null;
  openingHours: string | null;
  bookingInstructions: string | null;
  knowledgeBase: string;
  structuredKnowledge?: unknown;
  upcomingSlots?: Array<{ label: string }>;
};

export type PreviewResult = {
  content: string;
  intent: PreviewIntent;
  safetyHandoff: boolean;
};

// Word stems (diagnos, prescri, pregnan, contraindicat) must not end in \b, or
// "diagnose", "prescription", "pregnant" and "contraindications" never match.
const patterns = {
  urgent: /\b(chest pain|difficulty breathing|can(?:not|'t|’t|t| not) breathe|severe bleeding|unconscious|emergency|seena dard|saans (?:nahi|nahin)|khoon|behosh)\b|سینے? میں درد|سانس نہیں|شدید خون|بے ہوش|ایمرجنسی/iu,
  medicalAdvice: /\b(?:diagnos|prescri|pregnan|contraindicat)\p{L}*|\b(suitable|safe for me|side effects?|medicines?|dawa|tashkhees|munasib|nuksan)\b|تشخیص|دوا|نسخہ|میرے لیے محفوظ|نقصان|حاملہ/iu,
  handoff: /\b(human|person|agent|staff|representative|call me|insan|banda|team se|staff se)\b|انسان|نمائندہ|اسٹاف|کال کریں/iu,
  booking: /\b(appointment|book(?:ing)?|consultation|schedule|order|buy|quote|reservation|viewing|interested|book kar|appointment chahiye|order kar)\b|اپائنٹمنٹ|بکنگ|مشورہ|آرڈر|خرید|دلچسپی/iu,
  hours: /\b(hours?|open|close|closed|timings?|time|khula|khulay|band|waqt)\b|اوقات|وقت|کھلا|کھلے|بند/iu,
  location: /\b(where|address|location|located|kahan|kidhar|pata)\b|کہاں|پتہ|لوکیشن/iu,
};

const stopWords = new Set([
  'what', 'when', 'where', 'which', 'your', 'have', 'with', 'about', 'please', 'tell', 'does', 'this',
  'that', 'price', 'cost', 'service', 'available', 'kya', 'hai', 'hain', 'ka', 'ki', 'ke', 'aur', 'mujhe',
]);

/**
 * Clinic safety gate shared by the simulator and the live WhatsApp worker.
 * Returns the fixed escalation reply for urgent symptoms or medical-advice
 * requests at clinics, or null when the message is safe to answer normally.
 */
export function detectClinicSafety(
  business: Pick<PreviewBusiness, 'industry' | 'language'>,
  userMessage: string
): PreviewResult | null {
  const clinic = business.industry === 'medical_clinic' || business.industry === 'aesthetic_clinic';
  if (!clinic) return null;
  const message = userMessage.trim();
  const language = normalizeLanguage(business.language);

  if (patterns.urgent.test(message)) {
    return { content: copy(language).urgent, intent: 'urgent', safetyHandoff: true };
  }
  if (patterns.medicalAdvice.test(message)) {
    return { content: copy(language).medicalAdvice, intent: 'medical_advice', safetyHandoff: true };
  }
  return null;
}

export function evaluatePreviewResponse(business: PreviewBusiness, userMessage: string): PreviewResult {
  const message = userMessage.trim();
  const language = normalizeLanguage(business.language);

  const safety = detectClinicSafety(business, message);
  if (safety) return safety;
  if (patterns.handoff.test(message)) {
    return { content: copy(language).handoff, intent: 'handoff', safetyHandoff: false };
  }
  if (patterns.booking.test(message)) {
    const instructions = business.bookingInstructions?.trim();
    const baseReply = instructions ? `${copy(language).bookingPrefix} ${instructions}` : copy(language).bookingFallback;
    const slots = (business.upcomingSlots || []).slice(0, 3).map((s) => s.label);
    const slotSuffix = slots.length > 0 ? ` ${copy(language).slotsPrefix} ${slots.join(' | ')}.` : '';
    return {
      content: `${baseReply}${slotSuffix}`,
      intent: 'booking',
      safetyHandoff: false,
    };
  }
  if (patterns.hours.test(message) && business.openingHours?.trim()) {
    return { content: business.openingHours.trim(), intent: 'hours', safetyHandoff: false };
  }
  if (patterns.location.test(message) && business.address?.trim()) {
    return {
      content: copy(language).location(business.name, business.address.trim()),
      intent: 'location',
      safetyHandoff: false,
    };
  }

  const matchingFact = findBestFact(message, `${business.knowledgeBase}\n${structuredKnowledgeFacts(business.structuredKnowledge)}`);
  if (matchingFact) {
    return { content: matchingFact, intent: 'knowledge', safetyHandoff: false };
  }

  return { content: copy(language).unknown, intent: 'unknown', safetyHandoff: false };
}

function structuredKnowledgeFacts(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const data = value as { services?: Array<Record<string, unknown>>; faqs?: Array<Record<string, unknown>> };
  const services = Array.isArray(data.services) ? data.services.map((service) =>
    [service.name, service.price, service.description].filter(Boolean).join(': ')
  ) : [];
  const faqs = Array.isArray(data.faqs) ? data.faqs.map((faq) =>
    [faq.question, faq.answer].filter(Boolean).join(': ')
  ) : [];
  return [...services, ...faqs].join('\n');
}

export function pausedResponse(language: string): string {
  return copy(normalizeLanguage(language)).paused;
}

function findBestFact(message: string, knowledgeBase: string): string | null {
  const queryWords = tokenize(message).filter((word) => word.length > 2 && !stopWords.has(word));
  if (queryWords.length === 0) return null;

  const facts = knowledgeBase.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  let best: { fact: string; score: number } | null = null;
  for (const fact of facts) {
    const normalizedFact = fact.toLocaleLowerCase();
    const score = queryWords.reduce((total, word) => total + (normalizedFact.includes(word) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { fact, score };
  }
  return best?.fact || null;
}

function tokenize(value: string): string[] {
  return (value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
}

function normalizeLanguage(language: string): PreviewLanguage {
  if (language === 'urdu' || language === 'roman_urdu') return language;
  return 'english';
}

function copy(language: PreviewLanguage) {
  if (language === 'urdu') return {
    urgent: 'یہ ہنگامی صورتحال ہو سکتی ہے۔ فوراً مقامی ایمرجنسی سروس یا قریبی ہسپتال سے رابطہ کریں؛ واٹس ایپ کے جواب کا انتظار نہ کریں۔',
    medicalAdvice: 'میں تشخیص، دوا، یا علاج کی موزونیت کا فیصلہ نہیں کر سکتا۔ براہ کرم کسی مستند طبی ماہر یا کلینک کے اسٹاف سے بات کریں۔',
    handoff: 'ضرور۔ میں نے یہ گفتگو اسٹاف ممبر کے لیے نشان زد کر دی ہے۔',
    paused: 'اسسٹنٹ فی الحال موقوف ہے۔ اسٹاف Conversations میں اس ٹیسٹ کو جاری رکھ سکتا ہے۔',
    bookingPrefix: 'دلچسپی کا شکریہ۔',
    bookingFallback: 'دلچسپی کا شکریہ۔ براہ کرم اپنا نام اور پسندیدہ وقت بتائیں تاکہ اسٹاف رابطہ کر سکے۔',
    slotsPrefix: 'دستیاب اوقات:',
    location: (name: string, address: string) => `${name} کا پتہ ${address} ہے۔`,
    unknown: 'یہ معلومات محفوظ شدہ بزنس پروفائل میں موجود نہیں ہیں۔ براہ کرم Business Setup میں شامل کریں یا اسٹاف سے بات کریں۔',
  };
  if (language === 'roman_urdu') return {
    urgent: 'Yeh emergency ho sakti hai. Foran local emergency service ya qareebi hospital se rabta karein; WhatsApp jawab ka intezar na karein.',
    medicalAdvice: 'Main diagnosis, dawa, ya treatment ki suitability decide nahi kar sakta. Barah-e-karam qualified medical professional ya clinic staff se baat karein.',
    handoff: 'Zaroor. Main ne yeh conversation staff member ke liye mark kar di hai.',
    paused: 'Assistant filhal paused hai. Staff Conversations mein yeh test continue kar sakta hai.',
    bookingPrefix: 'Dilchaspi ka shukriya.',
    bookingFallback: 'Dilchaspi ka shukriya. Apna naam aur preferred time share karein taake staff follow up kar sake.',
    slotsPrefix: 'Agle available slots:',
    location: (name: string, address: string) => `${name} ka address ${address} hai.`,
    unknown: 'Yeh information saved business profile mein mojood nahi hai. Business Setup mein add karein ya staff se baat karein.',
  };
  return {
    urgent: 'This may be an emergency. Contact your local emergency service or nearest hospital now; do not wait for a WhatsApp reply.',
    medicalAdvice: 'I cannot diagnose, prescribe, or decide whether a treatment is suitable for you. Please speak with a qualified medical professional or clinic staff.',
    handoff: 'Of course. I have marked this conversation for a staff member to continue.',
    paused: 'The assistant is paused. A staff member can continue this test from the Conversations inbox.',
    bookingPrefix: 'Thanks for your interest.',
    bookingFallback: 'Thanks for your interest. Please share your name and preferred time so our staff can follow up.',
    slotsPrefix: 'Next available slots:',
    location: (name: string, address: string) => `${name} is located at ${address}.`,
    unknown: "I don't have that information in the saved business profile. Please add it in Business Setup or ask for a staff member.",
  };
}
