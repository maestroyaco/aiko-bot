// src/services/RequestOrchestrator.js
// Cola FIFO, 1 concurrencia, timeout por job para que peticiones lentas no bloqueen.
import _logger from '../lib/logger.js';

const logger = typeof _logger?.info === 'function' ? _logger : {
  info: (...a) => console.log('[INFO]', ...a),
  error: (...a) => console.error('[ERROR]', ...a),
  warn: (...a) => console.warn('[WARN]', ...a),
};

const JOB_TIMEOUT_MSG = 'Job timeout';

/**
 * Orquestador: cola de peticiones, procesamiento secuencial, timeout por job.
 * Garantiza orden (FIFO) y que una petición lenta no bloquee al resto.
 */
export class RequestOrchestrator {
  constructor(options = {}) {
    this.concurrency = options.concurrency ?? 1;
    this.cooldownMs = options.cooldownMs ?? 300;
    this.maxRetries = options.maxRetries ?? 2;
    this.jobTimeoutMs = options.jobTimeoutMs ?? 90_000;

    this.queue = [];
    this.running = 0;
    this.processing = false;
  }

  enqueue(jobFn) {
    if (typeof jobFn !== 'function') {
      throw new TypeError('RequestOrchestrator.enqueue requiere una función');
    }
    this.queue.push(jobFn);
    this.#processQueue();
  }

  async #processQueue() {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.running < this.concurrency && this.queue.length > 0) {
        const jobFn = this.queue.shift();
        const rest = this.queue.length;
        if (rest > 0) logger.info(`[Orchestrator] Cola: ${rest} esperando`);
        logger.info(`[Orchestrator] Iniciando job (cola restante: ${rest})`);
        this.running++;

        this.#executeWithBackoff(jobFn)
          .catch(err => {
            logger.error('[Orchestrator] Trabajo falló definitivamente:', err);
          })
          .finally(async () => {
            logger.info('[Orchestrator] Job terminado');
            this.running--;
            if (this.cooldownMs > 0) {
              await new Promise(res => setTimeout(res, this.cooldownMs));
            }
            this.processing = false;
            try {
              this.#processQueue();
            } catch (e) {
              logger.error('[Orchestrator] Error al llamar #processQueue:', e);
              this.#processQueue();
            }
          });
      }
      // Si la cola quedó vacía y no hay jobs en curso, liberar para que el próximo enqueue procese.
      if (this.running === 0) this.processing = false;
    } catch (err) {
      logger.error('[Orchestrator] Error al procesar la cola:', err);
      this.processing = false;
    }
  }

  async #executeWithBackoff(jobFn) {
    let attempt = 0;
    let delay = 400;

    while (attempt <= this.maxRetries) {
      try {
        await this.#runWithTimeout(jobFn);
        return;
      } catch (err) {
        if (err?.message === JOB_TIMEOUT_MSG) throw err;
        attempt++;
        if (attempt > this.maxRetries) throw err;

        logger.warn(`[Orchestrator] Falló intento ${attempt}/${this.maxRetries}. Reintentando en ${delay}ms`);
        await new Promise(res => setTimeout(res, delay));
        delay = Math.min(delay * 2, 5000);
      }
    }
  }

  #runWithTimeout(jobFn) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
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
