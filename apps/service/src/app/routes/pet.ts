import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import fastifyStatic from '@fastify/static';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { openSseStream, writeSseEvent, closeSseStream } from '../services/commands';
import { isLocalRequest } from '../services/local-request';
import { createPetSyncStore } from '../services/pet-sync/store';
import type { PetSyncOptions } from '../services/pet-sync/types';

const errorSchema = Type.Object({ message: Type.String() });
const stateSchema = Type.Object({
  phase: Type.Union(['idle', 'checking', 'downloading', 'complete', 'error'].map((value) => Type.Literal(value))),
  completed: Type.Number(), total: Type.Number(), added: Type.Number(), updated: Type.Number(),
  message: Type.String(), catalogRevision: Type.Union([Type.String(), Type.Null()]),
}, { additionalProperties: false });
const catalogSchema = Type.Object({
  revision: Type.String(), sourceCommit: Type.Union([Type.String(), Type.Null()]), checkedAt: Type.Union([Type.String(), Type.Null()]),
  sourceUrl: Type.String(), writeToken: Type.String(),
  clips: Type.Array(Type.Object({
    id: Type.String(), label: Type.String(), category: Type.String(), src: Type.String(),
    noMirror: Type.Boolean(), duration: Type.Optional(Type.Number()),
  }, { additionalProperties: false })),
}, { additionalProperties: false });

export default async function (fastify: FastifyInstance, options: Partial<PetSyncOptions>) {
  const routes = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const workspace = process.env.SCRIPTS_ROOT || process.cwd();
  const store = await createPetSyncStore({
    petBundledRoot: options.petBundledRoot ?? path.resolve(workspace, 'apps/web/src/assets/pets/bigfish'),
    petCacheRoot: options.petCacheRoot ?? path.resolve(workspace, 'tmp/pet-assets/bigfish'),
    petFetch: options.petFetch,
  }).catch(() => null);
  const unavailable = { message: 'Animation sync is unavailable. The bundled animations remain active.' };
  const unavailableState = { phase: 'error' as const, completed: 0, total: 0, added: 0, updated: 0, message: unavailable.message, catalogRevision: null };
  let cacheReady = false;
  if (store) {
    try { await mkdir(store.objectsRoot, { recursive: true }); cacheReady = true; }
    catch { /* Optional sync storage must not prevent CyberFish from starting. */ }
  }
  const writeToken = randomBytes(32).toString('hex');
  const streams = new Map<FastifyReply, () => void>();
  routes.addHook('onRequest', async (request, reply) => {
    if (!isLocalRequest(request)) return reply.code(403).send({ message: 'Animation sync is available only inside the local CyberFish app.' });
  });
  routes.get('/pet/catalog', {
    schema: { response: { 200: catalogSchema, 403: errorSchema, 503: errorSchema } },
  }, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!store) return reply.code(503).send(unavailable);
    return { ...store.catalog(), writeToken };
  });
  routes.post('/pet/sync', {
    bodyLimit: 1024,
    schema: {
      body: Type.Object({}, { additionalProperties: false }),
      response: { 202: stateSchema, 403: errorSchema, 409: errorSchema, 503: errorSchema },
    },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!store || !cacheReady) return reply.code(503).send(unavailable);
    if (request.headers['x-cyberfish-pet-token'] !== writeToken) return reply.code(403).send({ message: 'Reload the animation library before syncing.' });
    if (!store.start()) return reply.code(409).send({ message: 'Animation sync is already running.' });
    reply.code(202);
    return store.snapshot();
  });
  routes.get('/pet/sync/stream', {
    schema: { response: { 200: Type.String(), 403: errorSchema } },
  }, async (_request, reply) => {
    openSseStream(reply);
    writeSseEvent(reply, 'snapshot', store && cacheReady ? store.snapshot() : unavailableState);
    const unsubscribe = store?.subscribe((state) => {
      if (!reply.raw.destroyed && !reply.raw.writableEnded) writeSseEvent(reply, 'state', state);
    }) ?? (() => undefined);
    const heartbeat = setInterval(() => {
      if (!reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.write(': keepalive\n\n');
    }, 15000);
    heartbeat.unref();
    const cleanup = () => { clearInterval(heartbeat); unsubscribe(); streams.delete(reply); };
    streams.set(reply, cleanup);
    reply.raw.once('close', cleanup);
  });
  if (store && cacheReady) {
    routes.register(fastifyStatic, {
      root: store.objectsRoot, prefix: '/pet/assets/', decorateReply: false,
      allowedPath: (name) => /^\/?[a-f0-9]{40}\.webm$/.test(name) && store.canServe(path.posix.basename(name)),
      index: false, list: false, immutable: true, maxAge: '365d',
    });
  }
  fastify.addHook('preClose', async () => {
    for (const [reply, cleanup] of streams) { cleanup(); closeSseStream(reply); }
    await store?.close();
  });
}
