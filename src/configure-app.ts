import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { join } from 'node:path';

/**
 * Everything the API does to its Nest app before it starts serving.
 *
 * Both entry points call this: `src/main.ts` for Docker and local development,
 * and `api/index.ts` for the Vercel function. Keeping it in one place is what
 * stops the hosted demo drifting from the app the tests and CI run: validation,
 * the static demo page and the OpenAPI document are set up exactly once.
 */
export function configureApp(app: NestExpressApplication): void {
  // The one-page demo lives in public/ and talks to the API with fetch.
  // On Vercel the platform serves public/ itself, so a missing directory is fine.
  try {
    app.useStaticAssets(join(__dirname, '..', 'public'));
  } catch {
    // Static hosting is the platform's job there; the API still works without it.
  }

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const config = new DocumentBuilder()
    .setTitle('Study Planner API')
    .setDescription(
      'Subjects, tasks, reviews and generated study slots. The scheduler is weighted priority, then SM-2 spaced repetition, then greedy slot assignment with deferral.',
    )
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);
}

export type { INestApplication };
