import type { FastifyInstance, FastifyReply } from 'fastify';

const streamsByServer = new WeakMap<FastifyInstance['server'], Set<FastifyReply>>();

export const registerSseShutdown = (fastify: FastifyInstance) => {
  const streams = new Set<FastifyReply>();
  streamsByServer.set(fastify.server, streams);
  // Persistent streams must end before Fastify waits for HTTP connections to close.
  fastify.addHook('preClose', async () => {
    for (const reply of streams) closeSseStream(reply);
    streams.clear();
  });
};

export const writeSseEvent = (reply: FastifyReply, event: string, data: unknown) => {
  if (reply.raw.destroyed || reply.raw.writableEnded) return;
  reply.raw.write(`event: ${event}\n`);
  reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
};

export const openSseStream = (reply: FastifyReply) => {
  reply.hijack();
  const streams = streamsByServer.get(reply.server.server);
  streams?.add(reply);
  reply.raw.once('close', () => streams?.delete(reply));
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
};

export const closeSseStream = (reply: FastifyReply) => {
  if (!reply.raw.destroyed && !reply.raw.writableEnded) {
    reply.raw.end();
  }
};
