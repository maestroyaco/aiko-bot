// src/services/queueService.js
// Cola global para MCP + rate limit por usuario (10 consultas/minuto).
import { TokenBucket } from '../lib/TokenBucket.js';
import { RequestOrchestrator } from './RequestOrchestrator.js';

const MAX_PER_USER = parseInt(process.env.AIKO_MAX_REQUESTS_PER_USER || '10', 10);
const REFILL_PER_MINUTE = MAX_PER_USER;
const REFILL_RATE_PER_SECOND = REFILL_PER_MINUTE / 60;

const userBuckets = new Map();

function getBucket(userId) {
  let bucket = userBuckets.get(userId);
  if (!bucket) {
    bucket = new TokenBucket(MAX_PER_USER, REFILL_RATE_PER_SECOND);
    userBuckets.set(userId, bucket);
  }
  return bucket;
}

/**
 * Verifica si el usuario puede hacer una consulta y consume 1 token.
 * @param {string} userId - ID de Discord del usuario
 * @returns {{ allowed: boolean, remaining?: number }}
 */
export function checkAndConsumeUserLimit(userId) {
  const bucket = getBucket(userId);
  const allowed = bucket.consume(1);
  return { allowed };
}

const JOB_TIMEOUT_MS = parseInt(process.env.AIKO_JOB_TIMEOUT_MS || '90000', 10);

/**
 * Cola global: procesa 1 consulta a la vez, con timeout por job para no bloquear.
 */
export const orchestrator = new RequestOrchestrator({
  concurrency: 1,
  cooldownMs: 500,
  maxRetries: 2,
  jobTimeoutMs: JOB_TIMEOUT_MS,
});
