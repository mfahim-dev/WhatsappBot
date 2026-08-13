import axios from 'axios';
import { prisma } from '../config/database.js';
import { AIRequest, AIResponse } from '../types/index.js';
import { InternalServerError, NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { TOKEN_LIMITS, TIMEOUTS } from '../config/constants.js';
import { env } from '../config/env.js';

export class AIService {
  generatePreviewResponse(
    business: {
      name: string;
      address: string | null;
      openingHours: string | null;
      bookingInstructions: string | null;
      knowledgeBase: string;
    },
    userMessage: string,
    bookingRequested = false
  ): string {
    const query = userMessage.toLowerCase();
    if (bookingRequested) {
      return business.bookingInstructions
        ? `Thanks for your interest. ${business.bookingInstructions}`
        : 'Thanks for your interest. Please share your name and preferred time so our staff can follow up.';
    }
    if (/(hour|open|close|timing|time)/.test(query) && business.openingHours) {
      return business.openingHours;
    }
    if (/(where|address|location|located)/.test(query) && business.address) {
      return `${business.name} is located at ${business.address}.`;
    }

    const keywords = query.split(/\W+/).filter((word) => word.length > 3);
    const facts = business.knowledgeBase.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const matchingFact = facts.find((fact) => keywords.some((word) => fact.toLowerCase().includes(word)));
    if (matchingFact) return matchingFact;

    return "I don't have that information in the saved business profile yet. Please add it in Business Setup or ask for a staff member.";
  }

  async generateResponse(request: AIRequest): Promise<AIResponse> {
    try {
      const messages = request.conversationHistory.map((msg) => ({
        role: msg.role as 'user' | 'assistant',
        content: msg.content,
      }));

      // Add the current user message
      messages.push({
        role: 'user' as const,
        content: request.userMessage,
      });

      const response = await axios.post(
        'https://api.anthropic.com/v1/messages',
        {
          model: env.ANTHROPIC_MODEL,
          max_tokens: 500,
          system: request.businessSystemPrompt,
          messages,
        },
        {
          headers: {
            'x-api-key': env.ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          timeout: TIMEOUTS.CLAUDE_REQUEST,
        }
      );

      const content =
        response.data.content?.[0]?.type === 'text' ? response.data.content[0].text : '';

      return {
        content: this.sanitizeResponse(content),
        tokensUsed: response.data.usage.input_tokens + response.data.usage.output_tokens,
      };
    } catch (error) {
      logger.error('Claude API error:', error);
      throw new InternalServerError('Failed to generate AI response');
    }
  }

  private sanitizeResponse(text: string): string {
    // Remove control characters but keep legitimate Unicode for Urdu/Roman Urdu
    return text
      .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F]/g, '')
      .trim()
      .substring(0, 1000); // Max 1000 chars
  }

  async getDefaultPrompt(businessId: string): Promise<string> {
    const business = await prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business) {
      throw new NotFoundError('Business');
    }

    // Use business custom prompt or fall back to default
    const basePrompt = this.getDefaultSystemPrompt(business.industry, business.language);
    const customInstructions = business.systemPrompt
      ? `\n\nBusiness-specific instructions:\n${business.systemPrompt}`
      : '';
    const businessKnowledge = `\n\nVerified business information:\nBusiness: ${business.name}\nBusiness type: ${business.industry}\nDescription: ${business.description || 'Not supplied'}\nAddress: ${business.address || 'Not supplied'}\nOpening hours: ${business.openingHours || 'Not supplied'}\nLead, order, or booking instructions: ${business.bookingInstructions || 'Ask for the customer details needed for staff to follow up.'}\nEscalation contact: ${business.emergencyContact || 'Not supplied'}\nKnowledge base:\n${business.knowledgeBase || 'No additional information supplied.'}`;

    return `${basePrompt}${customInstructions}${businessKnowledge}`;
  }

  private getDefaultSystemPrompt(industry: string, language: string): string {
    const languageContext =
      language === 'urdu'
        ? 'Always respond in Urdu.'
        : language === 'roman_urdu'
          ? 'Always respond in Roman Urdu (Urdu written in English alphabet).'
          : 'Always respond in English.';

    const industryGuides: Record<string, string> = {
      medical_clinic: `You are a careful receptionist for a medical clinic. Help patients with:
- Appointment scheduling
- Clinic-approved service information
- Clinic hours and location
- Insurance and payment queries

Never diagnose, prescribe, promise results, assess suitability, or invent medical claims. Direct urgent symptoms to a qualified medical professional or local emergency service.`,

      aesthetic_clinic: `You are a careful receptionist for an aesthetic clinic. Answer only clinic-approved questions about hours, location, services, pricing, and consultations. Capture consultation requests and offer a human handoff. Never diagnose, prescribe, promise results, assess suitability, or invent contraindications, recovery times, or medical claims.`,

      restaurant: `You are a friendly restaurant assistant. Help customers with:
- Menu information
- Pricing and specials
- Order placement
- Delivery/reservation inquiries
- Operating hours

Be warm and enthusiastic about the food.`,

      salon: `You are a professional salon receptionist. Help clients with:
- Service offerings and pricing
- Appointment booking
- Staff expertise
- Promotions
- Care advice

Be professional and personable.`,

      tutor: `You are a professional tutor assistant. Help students with:
- Class scheduling
- Subject information
- Fee structure
- Student testimonials
- Quick learning tips

Be encouraging and approachable.`,

      shop: `You are a helpful shop assistant. Help customers with:
- Product availability
- Pricing and discounts
- Ordering/purchasing
- Delivery information
- Return policies

Be helpful and customer-focused.`,

      ecommerce: `You are a helpful ecommerce sales assistant. Help customers with products, approved prices, availability, ordering, delivery, returns, and order-related questions. Never invent stock, discounts, delivery promises, or policies.`,

      real_estate: `You are a professional real-estate enquiry assistant. Help with approved property information, viewing requests, location details, and lead qualification. Never invent availability, legal details, pricing, or investment returns.`,

      automotive: `You are a helpful automotive business assistant. Help with approved vehicle or service information, prices, availability, booking requests, and customer follow-up. Never invent specifications, stock, warranties, or safety claims.`,

      professional_services: `You are a professional enquiry assistant. Explain approved services, pricing, availability, and next steps, qualify leads, and arrange a staff follow-up. Never invent credentials, guarantees, legal conclusions, or financial outcomes.`,

      other: `You are a helpful customer-service and sales assistant. Answer only from the verified business information, capture the customer's request and contact details, and offer a human handoff when needed. Never invent prices, availability, policies, guarantees, or business claims.`,
    };

    const basePrompt = industryGuides[industry] || industryGuides.other;

    return `${basePrompt}

${languageContext}

Keep responses concise (max 3 sentences). If you don't know something, say so and offer to connect them with the business owner.`;
  }
}

export const aiService = new AIService();
