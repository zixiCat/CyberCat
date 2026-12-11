import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from '@sinclair/typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createSettingsStore } from '../services/settings/store';
import { isLocalRequest } from '../services/local-request';

const responseSchema = Type.Object({
  filePath: Type.String(), revision: Type.String(), restartRequired: Type.Boolean(), writeToken: Type.String(),
  fields: Type.Array(Type.Object({
    key: Type.String(), label: Type.String(), group: Type.String(), secret: Type.Boolean(),
    value: Type.String(), configured: Type.Boolean(), placeholder: Type.String(), description: Type.String(),
    options: Type.Optional(Type.Array(Type.Object({ label: Type.String(), value: Type.String() }))),
  }, { additionalProperties: false })),
}, { additionalProperties: false });

export default async function (fastify: FastifyInstance, options: { settingsFilePath?: string }) {
  const routes = fastify.withTypeProvider<TypeBoxTypeProvider>();
  const store = createSettingsStore(options.settingsFilePath ?? path.resolve(process.env.SCRIPTS_ROOT || process.cwd(), '.env'));
  const writeToken = randomBytes(32).toString('hex');
  const errorSchema = Type.Object({ message: Type.String() });
  const onRequest = async (request: FastifyRequest, reply: import('fastify').FastifyReply) => {
    reply.header('Cache-Control', 'no-store');
    if (!isLocalRequest(request)) return reply.code(403).send({ message: 'Settings are available only inside the local CyberFish app.' });
  };
  const report = (error: unknown, reply: import('fastify').FastifyReply) => {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 400 || status === 409) return reply.code(status).send({ message: (error as Error).message });
    fastify.log.error('Could not access the CyberFish settings file.');
    return reply.code(500).send({ message: 'Could not access the settings file. Check that the workspace is writable.' });
  };
  routes.get('/settings', {
    onRequest,
    schema: { response: { 200: responseSchema, 403: errorSchema, 500: errorSchema } },
  }, async (_request, reply) => {
    try { return { ...await store.read(), writeToken }; } catch (error) { return report(error, reply); }
  });
  routes.post('/settings', {
    onRequest, bodyLimit: 65536,
    schema: {
      body: Type.Object({ revision: Type.String({ pattern: '^[a-f0-9]{64}$' }), updates: Type.Record(Type.String(), Type.String({ maxLength: 4096 }), { minProperties: 1, maxProperties: 30 }) }, { additionalProperties: false }),
      response: { 200: responseSchema, 400: errorSchema, 403: errorSchema, 409: errorSchema, 500: errorSchema },
    },
  }, async (request, reply) => {
    if (request.headers['x-cyberfish-settings-token'] !== writeToken) return reply.code(403).send({ message: 'Reload settings before saving.' });
    try { return { ...await store.save(request.body.revision, request.body.updates), writeToken }; }
    catch (error) { return report(error, reply); }
  });
}
