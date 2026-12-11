import { Response } from 'express';

export type RealtimeEventType =
  | 'new_message'
  | 'new_lead'
  | 'takeover_updated'
  | 'conversation.updated'
  | 'lead.updated'
  | 'appointment.updated'
  | 'reminder.updated'
  | 'order.updated'
  | 'message.status'
  | 'connected';

export type RealtimeEvent = {
  type: RealtimeEventType;
  businessId: string;
  data?: unknown;
};

const clients = new Map<string, Set<Response>>();

export function subscribeToBusiness(businessId: string, response: Response): () => void {
  const subscribers = clients.get(businessId) || new Set<Response>();
  subscribers.add(response);
  clients.set(businessId, subscribers);
  return () => {
    subscribers.delete(response);
    if (subscribers.size === 0) {
      clients.delete(businessId);
    }
  };
}

export function publishBusinessEvent(event: RealtimeEvent): void {
  const subscribers = clients.get(event.businessId);
  if (!subscribers || subscribers.size === 0) return;

  const dataPayload = JSON.stringify(event);
  const messageBlock = `event: ${event.type}\ndata: ${dataPayload}\n\n`;
  const defaultBlock = `data: ${dataPayload}\n\n`;

  for (const response of subscribers) {
    try {
      response.write(messageBlock);
      response.write(defaultBlock);
    } catch {
      // Ignore write errors on closed sockets
    }
  }
}

export function getSubscriberCount(businessId: string): number {
  return clients.get(businessId)?.size || 0;
}

export function clearSubscribers(): void {
  clients.clear();
}
