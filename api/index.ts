/**
 * Vercel entry point.
 *
 * Vercel runs this as a serverless function. Nest boots once per container and
 * the Express instance handles every request, so the app is not re-created on
 * each invocation. It is configured by the same `configureApp` that
 * `src/main.ts` uses, so validation and `/docs` behave here exactly as they do
 * in Docker. Local development still uses `npm run start:dev` or the Compose
 * stack; this file exists only for the hosted demo.
 */
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

let cached: express.Express | null = null;

async function createServer(): Promise<express.Express> {
  const server = express();
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    new ExpressAdapter(server),
    { logger: ['error', 'warn'] },
  );
  configureApp(app);
  app.enableCors();
  await app.init();
  return server;
}

export default async function handler(request: express.Request, response: express.Response): Promise<void> {
  if (!cached) {
    cached = await createServer();
  }
  cached(request, response);
}
