/**
 * Implementa el algoritmo Token Bucket para el rate limiting.
 * Permite ráfagas (bursts) de peticiones y luego las limita a una tasa constante.
 */
export class TokenBucket {
  constructor(capacity, refillRatePerSecond) {
    this.capacity = capacity; // Máximo de tokens que puede contener el cubo (ráfaga)
    this.refillRate = refillRatePerSecond; // Cuántos tokens se añaden por segundo
    this.tokens = capacity; // El cubo empieza lleno
    this.lastRefill = Date.now();
  }

  /**
   * Intenta consumir uno o más tokens del cubo.
   * @param {number} [tokens=1] El número de tokens a consumir.
   * @returns {boolean} `true` si hay suficientes tokens, `false` en caso contrario.
   */
  consume(tokens = 1) {
    this.#refill();

    if (this.tokens >= tokens) {
      this.tokens -= tokens;
      return true; // Petición permitida
    }

    return false; // Rate limit alcanzado
  }

  /**
   * Método privado para rellenar el cubo con tokens basados en el tiempo transcurrido.
   */
  #refill() {
    const now = Date.now();
    const timePassedInSeconds = (now - this.lastRefill) / 1000;
    
    if (timePassedInSeconds > 0) {
        const tokensToAdd = timePassedInSeconds * this.refillRate;
        this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
        this.lastRefill = now;
    }
  }
}