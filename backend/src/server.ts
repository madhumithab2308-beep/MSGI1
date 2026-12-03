import { loadEnvironment } from './config/environment';
import { initializeFirebaseAdmin } from './config/firebaseAdmin';
import { createApp } from './app';

function bootstrap(): void {
  const env = loadEnvironment();
  const firebase = initializeFirebaseAdmin(env);
  const app = createApp({ env, firebase });

  const server = app.listen(env.port, '0.0.0.0', () => {
    console.info(
      JSON.stringify({
        severity: 'INFO',
        message: 'MSGI One verification backend listening',
        port: env.port,
        nodeEnv: env.nodeEnv,
        projectId: env.firebaseProjectId,
        appCheckEnforced: env.appCheckEnforce,
      })
    );
  });

  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;

  const shutdown = (signal: string) => {
    console.info(
      JSON.stringify({
        severity: 'INFO',
        message: `Received ${signal}, shutting down gracefully`,
      })
    );
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap();
