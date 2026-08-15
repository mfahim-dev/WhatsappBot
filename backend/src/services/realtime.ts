import { Response } from 'express';

export type RealtimeEventType = 'conversation.updated' | 'lead.updated' | 'message.status';
export type RealtimeEvent = { type: RealtimeEventType; businessId: string; data?: unknown };

const clients = new Map<string, Set<Response>>();

export function subscribeToBusiness(businessId: string, response: Response): () => void {
  const subscribers = clients.get(businessId) || new Set<Response>();
  subscribers.add(response);
  clients.set(businessId, subscribers);
  return () => {
    subscribers.delete(response);
    if (subscribers.size === 0) clients.delete(businessId);
  };
}

export function publishBusinessEvent(event: RealtimeEvent): void {
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const response of clients.get(event.businessId) || []) response.write(payload);
}
