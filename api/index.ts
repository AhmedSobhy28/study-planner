/**
 * Vercel entry point.
 *
 * Vercel runs this as a serverless function. Nest boots once per container and
 * the Express instance handles every request, so the app is not re-created on
 * each invocation. Local development still uses `npm run start:dev` or the
 * Docker Compose stack; this file exists only for the hosted demo.
 */
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import { AppModule } from '../src/app.module';

let cached: express.Express | null = null;

async function createServer(): Promise<express.Express> {
  const server = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(server), { logger: ['error', 'warn'] });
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
