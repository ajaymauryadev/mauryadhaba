import { handleApi } from "../../apps/api/src/cloudflare";

export const onRequest = (context: { request: Request; env: { DB: any; SETUP_KEY: string } }) =>
  handleApi(context.request, context.env);
