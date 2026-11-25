import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePreviewResponse } from '../dist/services/previewEngine.js';

const business = {
  name: 'Example Aesthetics',
  industry: 'aesthetic_clinic',
  language: 'english',
  address: 'Clifton, Karachi',
  openingHours: 'Monday-Saturday: 10am-7pm',
  bookingInstructions: 'Share your name and preferred consultation time.',
  knowledgeBase: 'Hydrafacial: PKR 8,000.\nLaser consultation: PKR 2,000.\nParking is available.',
};

test('returns saved opening hours without inventing details', () => {
  const result = evaluatePreviewResponse(business, 'What are your opening hours?');
  assert.equal(result.intent, 'hours');
  assert.equal(result.content, business.openingHours);
});

test('selects the strongest matching approved fact', () => {
  const result = evaluatePreviewResponse(business, 'What is the Hydrafacial price?');
  assert.equal(result.intent, 'knowledge');
  assert.equal(result.content, 'Hydrafacial: PKR 8,000.');
});

test('uses structured services and FAQs as approved facts', () => {
  const result = evaluatePreviewResponse({
    ...business,
    knowledgeBase: '',
    structuredKnowledge: {
      services: [{ name: 'Microneedling', price: 'PKR 12,000', description: 'Consultation required' }],
      faqs: [{ question: 'Do you have parking?', answer: 'Valet parking is available.' }],
    },
  }, 'What is the Microneedling price?');
  assert.equal(result.intent, 'knowledge');
  assert.match(result.content, /Microneedling.*PKR 12,000/);
});

test('falls back instead of inventing a missing price', () => {
  const result = evaluatePreviewResponse(business, 'What is the Botox price?');
  assert.equal(result.intent, 'unknown');
  assert.match(result.content, /don't have that information/i);
});

test('detects Roman Urdu booking intent', () => {
  const result = evaluatePreviewResponse({ ...business, language: 'roman_urdu' }, 'Mujhe appointment chahiye');
  assert.equal(result.intent, 'booking');
  assert.match(result.content, /Dilchaspi ka shukriya/);
});

test('responds in Urdu for an Urdu location question', () => {
  const result = evaluatePreviewResponse({ ...business, language: 'urdu' }, 'آپ کہاں ہیں؟');
  assert.equal(result.intent, 'location');
  assert.match(result.content, /پتہ/);
});

test('hands urgent clinic symptoms to emergency care', () => {
  const result = evaluatePreviewResponse(business, 'I have chest pain and cannot breathe');
  assert.equal(result.intent, 'urgent');
  assert.equal(result.safetyHandoff, true);
  assert.match(result.content, /emergency/i);
});

test('refuses diagnosis and treatment suitability decisions', () => {
  const result = evaluatePreviewResponse(business, 'Is this treatment safe for me while pregnant?');
  assert.equal(result.intent, 'medical_advice');
  assert.equal(result.safetyHandoff, true);
  assert.match(result.content, /cannot diagnose|cannot.*suitable/i);
});

test('escalates every inflected form of a clinic medical-advice keyword', () => {
  for (const message of [
    'Can you diagnose my rash?',
    'I need a diagnosis',
    'Can you prescribe something?',
    'Do I need a prescription?',
    'I am pregnant, can I get Botox?',
    'Can I book Botox during pregnancy?',
    'Any contraindications for fillers?',
    'Which medicines should I stop?',
  ]) {
    const result = evaluatePreviewResponse(business, message);
    assert.equal(result.intent, 'medical_advice', message);
    assert.equal(result.safetyHandoff, true, message);
  }
});

test('escalates common breathing-emergency phrasings', () => {
  for (const message of ["I can't breathe after the filler", 'I cant breathe', 'I can’t breathe', 'I can not breathe']) {
    const result = evaluatePreviewResponse(business, message);
    assert.equal(result.intent, 'urgent', message);
    assert.equal(result.safetyHandoff, true, message);
  }
});

test('does not apply clinic safety rules to non-clinic businesses', () => {
  const result = evaluatePreviewResponse({ ...business, industry: 'restaurant' }, 'Do you have a prescription menu?');
  assert.equal(result.safetyHandoff, false);
});

test('formats structured knowledge into clean readable text for system prompts', async () => {
  const { formatStructuredKnowledge } = await import('../dist/services/ai.service.js');
  const formatted = formatStructuredKnowledge({
    services: [{ name: 'Hydrafacial', price: 'PKR 8,000', description: 'Deep cleansing' }],
    faqs: [{ question: 'Is parking available?', answer: 'Yes, valet parking is free.' }],
  });
  assert.match(formatted, /Approved Services & Pricing/);
  assert.match(formatted, /- Hydrafacial - Price: PKR 8,000 \(Deep cleansing\)/);
  assert.match(formatted, /Frequently Asked Questions/);
  assert.match(formatted, /Q: Is parking available\?\nA: Yes, valet parking is free\./);
});
