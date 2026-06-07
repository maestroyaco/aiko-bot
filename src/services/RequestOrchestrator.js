// src/services/RequestOrchestrator.js
// Cola FIFO con límite de 10 preguntas, concurrencia 1, timeout por job.
import _logger from '../lib/logger.js';
import { resetSessionCache } from '../lib/mcpClient.js';
import { QueueFullError } from '../lib/errors.js';

const logger = typeof _logger?.info === 'function' ? _logger : {
  info: (...a) => console.log('[INFO]', ...a),
  error: (...a) => console.error('[ERROR]', ...a),
  warn: (...a) => console.warn('[WARN]', ...a),
};

const JOB_TIMEOUT_MSG = 'Job timeout';

/**
 * Orquestador: cola de peticiones con límite estricto de 10.
 * Procesamiento secuencial (concurrency=1), timeout por job.
 * Garantiza orden FIFO y que una petición lenta no bloquee al resto.
 */
export class RequestOrchestrator {
  constructor(options = {}) {
    this.concurrency = options.concurrency ?? 1;
    this.cooldownMs = options.cooldownMs ?? 200;
    this.maxRetries = options.maxRetries ?? 1;
    this.jobTimeoutMs = options.jobTimeoutMs ?? 120_000;
    this.maxQueueSize = options.maxQueueSize ?? 10;

    this.queue = [];
    this.running = 0;
    this.processing = false;
  }

  /** Número de jobs en espera (sin contar el que se está ejecutando). */
  get pending() {
    return this.queue.length;
  }

  /** Número total de jobs (en cola + ejecutándose). */
  get size() {
    return this.queue.length + this.running;
  }

  /**
   * Encola un job. Lanza QueueFullError si la cola ya tiene 10 pendientes.
   * @param {Function} jobFn - Función async a ejecutar.
   * @returns {{ position: number }} Posición en la cola.
   */
  enqueue(jobFn) {
    if (typeof jobFn !== 'function') {
      throw new TypeError('RequestOrchestrator.enqueue requiere una función');
    }

    if (this.queue.length >= this.maxQueueSize) {
      throw new QueueFullError(
        `La cola está llena (${this.maxQueueSize} preguntas pendientes). Intenta de nuevo en unos segundos.`
      );
    }

    const position = this.queue.length + (this.running > 0 ? 1 : 0);
    logger.info(`[Orchestrator] Job encolado. Posición: ${position}, pendientes: ${this.queue.length + 1}`);
    this.queue.push(jobFn);

    setImmediate(() => this.#processQueue());
    return { position };
  }

  async #processQueue() {
    if (this.processing) return;
    this.processing = true;

    while (this.running < this.concurrency && this.queue.length > 0) {
      const jobFn = this.queue.shift();
      const rest = this.queue.length;
      if (rest > 0) logger.info(`[Orchestrator] Cola: ${rest} esperando`);
      logger.info(`[Orchestrator] Iniciando job (cola restante: ${rest})`);
      this.running++;

      this.#executeWithBackoff(jobFn)
        .catch(err => {
          logger.error('[Orchestrator] Trabajo falló definitivamente:', err?.message || err);
        })
        .finally(async () => {
          logger.info('[Orchestrator] Job terminado');
          this.running--;

          if (this.cooldownMs > 0) {
            await new Promise(res => setTimeout(res, this.cooldownMs));
          }

          this.processing = false;

          if (this.queue.length > 0) {
            setImmediate(() => this.#processQueue());
          }
        });
    }

    if (this.running === 0) {
      this.processing = false;
    }
  }

  async #executeWithBackoff(jobFn) {
    let attempt = 0;
    let delay = 300;

    while (attempt <= this.maxRetries) {
      try {
        await this.#runWithTimeout(jobFn);
        return;
      } catch (err) {
        if (err?.message === JOB_TIMEOUT_MSG) {
          logger.warn('[Orchestrator] Job superó timeout, reiniciando sesión MCP...');
          resetSessionCache();
          throw err;
        }
        attempt++;
        if (attempt > this.maxRetries) throw err;

        logger.warn(`[Orchestrator] Falló intento ${attempt}/${this.maxRetries}. Reintentando en ${delay}ms`);
        await new Promise(res => setTimeout(res, delay));
        delay = Math.min(delay * 2, 3000);
      }
    }
  }

  #runWithTimeout(jobFn) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        logger.warn(`[Orchestrator] Timeout de ${this.jobTimeoutMs}ms alcanzado`);
        reject(new Error(JOB_TIMEOUT_MSG));
      }, this.jobTimeoutMs);

      Promise.resolve(jobFn())
        .then(res => {
          clearTimeout(timer);
          resolve(res);
        })
        .catch(err => {
          clearTimeout(timer);
          reject(err);
        });
    });
  }
}
