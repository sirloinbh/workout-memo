// web-push 4 ships no types and @types/web-push is not installed (#260), so only the part
// the app calls is declared here.
declare module 'web-push' {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
  export type SendOptions = {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    TTL?: number;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    topic?: string;
  };
  // web-push 4 is an ES module with named exports and no default export.
  export function sendNotification(
    subscription: PushSubscription,
    payload: string,
    options?: SendOptions,
  ): Promise<{ statusCode: number }>;
}
