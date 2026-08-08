import Anthropic from '@anthropic-ai/sdk';
import { prisma } from '../config/database.js';
import { AIRequest, AIResponse } from '../types/index.js';
import { InternalServerError, NotFoundError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { TOKEN_LIMITS, TIMEOUTS } from '../config/constants.js';

const anthropic = new Anthropic();

export class AIService {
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

      const response = await anthropic.messages.create(
        {
          model: 'claude-3-5-sonnet-20241022',
          max_tokens: 500,
          system: request.businessSystemPrompt,
          messages,
        },
        {
          timeout: TIMEOUTS.CLAUDE_REQUEST,
        }
      );

      const content =
        response.content[0].type === 'text' ? response.content[0].text : '';

      return {
        content: this.sanitizeResponse(content),
        tokensUsed: response.usage.input_tokens + response.usage.output_tokens,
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
    if (business.systemPrompt) {
      return business.systemPrompt;
    }

    return this.getDefaultSystemPrompt(business.industry, business.language);
  }

  private getDefaultSystemPrompt(industry: string, language: string): string {
    const languageContext =
      language === 'urdu'
        ? 'Always respond in Urdu.'
        : language === 'roman_urdu'
          ? 'Always respond in Roman Urdu (Urdu written in English alphabet).'
          : 'Always respond in English.';

    const industryGuides: Record<string, string> = {
      clinic: `You are a professional medical receptionist for a clinic. Help patients with:
- Appointment scheduling
- General medical questions (with disclaimer to consult doctor)
- Clinic hours and location
- Insurance and payment queries

Be polite, professional, and direct.`,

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
    };

    const basePrompt = industryGuides[industry] || industryGuides.shop;

    return `${basePrompt}

${languageContext}

Keep responses concise (max 3 sentences). If you don't know something, say so and offer to connect them with the business owner.`;
  }
}

export const aiService = new AIService();
