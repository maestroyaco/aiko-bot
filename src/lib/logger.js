import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.splat(),
    winston.format.json()
  ),
  defaultMeta: { service: 'aiko-discord-bot' },
  transports: [
    // Escribir todos los logs con nivel 'error' o menos en `logs/error.log`
    new winston.transports.File({ filename: 'logs/error.log', level: 'error' }),
    // Escribir todos los logs con nivel 'info' o menos en `logs/combined.log`
    new winston.transports.File({ filename: 'logs/combined.log' }),
  ],
});

// Consola: en desarrollo con color; en producción mensaje corto para pm2 logs
logger.add(new winston.transports.Console({
  format: process.env.NODE_ENV === 'production'
    ? winston.format.printf(({ level, message, timestamp }) => `${timestamp} [${level.toUpperCase()}] ${message}`)
    : winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, stack }) => {
          if (stack) return `${timestamp} ${level}: ${message}\n${stack}`;
          return `${timestamp} ${level}: ${message}`;
        })
    ),
}));

export default logger;