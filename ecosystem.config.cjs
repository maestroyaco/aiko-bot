module.exports = {
  apps: [
    {
      name: 'aiko-bot',
      script: './src/index.js',
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '300M',
      // Reinicio con backoff: espera antes de relanzar tras crash
      restart_delay: 3000,
      // Máximo 10 reinicios en 60s antes de parar
      max_restarts: 10,
      min_uptime: '10s',
      env: {
        NODE_ENV: 'production',
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      merge_logs: true,
    },
  ],
};
