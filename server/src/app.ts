// Builds the HTTP API for Favorite Order App. Access rules mirror the old row-level security:
// users only see their own data plus orders explicitly shared with them by accepted friends.
import 'reflect-metadata';
import { INestApplication, LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import express, { NextFunction, Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { AppModule, AppOptions } from './app.module';
import { pgSettings } from './config/env';
import { ensureSchema } from './database/data-source';

export type { AppOptions } from './app.module';

export async function createApp(options: AppOptions = {}, logger: LogLevel[] = ['error', 'warn']): Promise<INestApplication> {
  const pg = pgSettings(options.pg);
  await ensureSchema(pg);
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(options, pg), { bodyParser: false, logger });
  app.disable('x-powered-by');
  app.set('etag', false);
  app.enableCors({
    origin: '*',
    allowedHeaders: 'Content-Type, Authorization',
    methods: 'GET, POST, PATCH, DELETE, OPTIONS',
  });
  // Bodies are parsed as JSON whatever the content type; malformed JSON is a 400.
  app.use(express.json({ type: () => true, limit: '1mb' }));
  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const status = err.type === 'entity.too.large' ? 413 : 400;
    res.status(status).json({ error: status === 413 ? 'Request body too large' : 'Invalid JSON body' });
  });
  await app.init();
  return app;
}

/** The TypeORM data source used by an app created with createApp. */
export const dataSourceOf = (app: INestApplication) => app.get(DataSource);
