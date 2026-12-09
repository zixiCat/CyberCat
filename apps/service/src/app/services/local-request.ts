import type { FastifyRequest } from 'fastify';

/** Keep workspace-changing controls on the app's own local origin. */
export const isLocalRequest = (request: FastifyRequest) => {
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.ip)) return false;
  let hostname: string;
  try { hostname = new URL(`http://${request.headers.host}`).hostname; } catch { return false; }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return false;
  const origin = request.headers.origin;
  const site = request.headers['sec-fetch-site'];
  return (!origin || origin === `http://${request.headers.host}`) && (!site || site === 'same-origin' || site === 'none');
};
