import { prisma } from '../config/database.js';
import { logger } from '../utils/logger.js';

export class PaymentService {
  async handleStripeWebhook(event: any) {
    switch (event.type) {
      case 'payment_intent.succeeded':
        return this.handlePaymentSucceeded(event.data.object);
      case 'customer.subscription.created':
        return this.handleSubscriptionCreated(event.data.object);
      case 'customer.subscription.deleted':
        return this.handleSubscriptionDeleted(event.data.object);
      default:
        logger.info(`Unhandled webhook event: ${event.type}`);
    }
  }

  private async handlePaymentSucceeded(paymentIntent: any) {
    const stripeCustomerId = paymentIntent.customer;

    // Find business by Stripe customer ID
    const business = await prisma.business.findUnique({
      where: { stripeCustomerId },
    });

    if (!business) {
      logger.warn(`Business not found for Stripe customer: ${stripeCustomerId}`);
      return;
    }

    // Record payment
    await prisma.payment.create({
      data: {
        businessId: business.id,
        stripePaymentId: paymentIntent.id,
        amount: paymentIntent.amount,
        currency: paymentIntent.currency.toUpperCase(),
        status: 'succeeded',
      },
    });

    logger.info(`Payment recorded for business: ${business.id}`);
  }

  private async handleSubscriptionCreated(subscription: any) {
    const stripeCustomerId = subscription.customer;

    const business = await prisma.business.findUnique({
      where: { stripeCustomerId },
    });

    if (!business) {
      logger.warn(`Business not found for Stripe customer: ${stripeCustomerId}`);
      return;
    }

    // Determine plan based on subscription items
    const planId = subscription.items.data[0]?.price.id;
    const messageLimit = this.getMessageLimitForPlan(planId);

    await prisma.business.update({
      where: { id: business.id },
      data: {
        subscriptionStatus: 'active',
        subscriptionPlanId: planId,
        monthlyMessageLimit: messageLimit,
      },
    });

    logger.info(`Subscription activated for business: ${business.id}`);
  }

  private async handleSubscriptionDeleted(subscription: any) {
    const stripeCustomerId = subscription.customer;

    const business = await prisma.business.findUnique({
      where: { stripeCustomerId },
    });

    if (!business) {
      logger.warn(`Business not found for Stripe customer: ${stripeCustomerId}`);
      return;
    }

    await prisma.business.update({
      where: { id: business.id },
      data: {
        subscriptionStatus: 'canceled',
        monthlyMessageLimit: 100, // Back to free tier
      },
    });

    logger.info(`Subscription canceled for business: ${business.id}`);
  }

  private getMessageLimitForPlan(planId: string): number {
    // Map Stripe plan IDs to message limits
    // This should be kept in sync with your Stripe dashboard
    const planLimits: Record<string, number> = {
      // Example plan IDs - replace with your actual Stripe plan IDs
      price_starter: 1000,
      price_pro: 10000,
      price_enterprise: 100000,
    };

    return planLimits[planId] || 100; // Default to free tier
  }
}

export const paymentService = new PaymentService();
