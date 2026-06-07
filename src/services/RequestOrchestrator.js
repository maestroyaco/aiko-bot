// src/services/RequestOrchestrator.js
// Cola FIFO, 1 concurrencia, timeout por job para que peticiones lentas no bloqueen.
import _logger from '../lib/logger.js';
import { resetSessionCache } from '../lib/mcpClient.js';

const logger = typeof _logger?.info === 'function' ? _logger : {
  info: (...a) => console.log('[INFO]', ...a),
  error: (...a) => console.error('[ERROR]', ...a),
  warn: (...a) => console.warn('[WARN]', ...a),
};

const JOB_TIMEOUT_MSG = 'Job timeout';

/**
 * Orquestador: cola de peticiones, procesamiento secuencial, timeout por job.
 * Garantiza orden (FIFO) y que una petición lenta no bloquee al resto.
 * Soporta hasta 10 preguntas consecutivas en cola.
 */
export class RequestOrchestrator {
  constructor(options = {}) {
    this.concurrency = options.concurrency ?? 1;
    this.cooldownMs = options.cooldownMs ?? 200; // Reducido para mayor fluidez
    this.maxRetries = options.maxRetries ?? 1;   // Menos reintentos para evitar bloqueos
    this.jobTimeoutMs = options.jobTimeoutMs ?? 120_000; // 120s timeout

    this.queue = [];
    this.running = 0;
    this.processing = false;
    this.currentJobController = null; // Para cancelar jobs pendientes
  }

  enqueue(jobFn) {
    if (typeof jobFn !== 'function') {
      throw new TypeError('RequestOrchestrator.enqueue requiere una función');
    }
    const queuePosition = this.queue.length + (this.running > 0 ? 1 : 0);
    logger.info(`[Orchestrator] Job encolado. Posición: ${queuePosition}`);
    this.queue.push(jobFn);
    
    // Procesar la cola de forma asíncrona sin esperar
    setImmediate(() => this.#processQueue());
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

      // Ejecutar sin await para no bloquear el loop
      this.#executeWithBackoff(jobFn)
        .catch(err => {
          logger.error('[Orchestrator] Trabajo falló definitivamente:', err?.message || err);
        })
        .finally(async () => {
          logger.info('[Orchestrator] Job terminado');
          this.running--;
          this.currentJobController = null;
          
          if (this.cooldownMs > 0) {
            await new Promise(res => setTimeout(res, this.cooldownMs));
          }
          
          // Resetear processing para permitir el siguiente ciclo
          this.processing = false;
          
          // Continuar procesando si hay más jobs
          if (this.queue.length > 0) {
            setImmediate(() => this.#processQueue());
          }
        });
    }
    
    // Si no hay jobs en ejecución, liberar processing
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
          resetSessionCache(); // Limpiar sesión cacheada para forzar reconexión
          throw err; // No reintentar timeout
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
      const controller = new AbortController();
      this.currentJobController = controller;
      
      const timer = setTimeout(() => {
        logger.warn(`[Orchestrator] Timeout de ${this.jobTimeoutMs}ms alcanzado`);
        if (controller) controller.abort();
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
