export const MESSAGE_STATUSES = ['pending', 'sent', 'delivered', 'read', 'failed', 'received'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

const rank: Record<MessageStatus, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
  received: 5,
};

export function shouldApplyMessageStatus(current: string, next: string): boolean {
  if (!(next in rank)) return false;
  if (next === 'failed') return current !== 'read';
  if (!(current in rank)) return true;
  return rank[next as MessageStatus] >= rank[current as MessageStatus];
}

export function getStatusFailureReason(status: any): string | null {
  const error = status?.errors?.[0];
  if (!error) return null;
  return String(error.title || error.message || error.error_data?.details || 'WhatsApp delivery failed').slice(0, 1000);
}
