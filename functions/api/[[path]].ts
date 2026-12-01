import { handleApi } from "../../apps/api/src/cloudflare";

export const onRequest = (context: { request: Request; env: { DB: any; SETUP_KEY: string; VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string }; waitUntil: (promise: Promise<unknown>) => void }) =>
  handleApi(context.request, context.env, context.waitUntil.bind(context));
