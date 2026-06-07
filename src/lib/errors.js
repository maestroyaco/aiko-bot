/**
 * Error personalizado para indicar que un usuario ha excedido su límite de peticiones.
 */
export class RateLimitError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RateLimitError';
  }
}

/**
 * Error personalizado para indicar que la cola de trabajos está llena.
 */
export class QueueFullError extends Error {
    constructor(message) {
        super(message);
        this.name = 'QueueFullError';
    }
}