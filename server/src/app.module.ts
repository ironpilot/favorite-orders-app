import { DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth';
import { ApiExceptionFilter } from './common/exception.filter';
import { APP_URL, CLOCK, Clock, consoleMailer, MAILER, Mailer } from './common/options';
import { PgSettings } from './config/env';
import { dataSourceOptions } from './database/data-source';
import { Db } from './database/db.service';
import { FriendsModule } from './friends/friends.module';
import { OrdersModule } from './orders/orders.module';
import { SharingModule } from './sharing/sharing.module';

export interface AppOptions {
  mailer?: Mailer;
  clock?: Clock;
  appUrl?: string;
  /** Overrides for the PostgreSQL settings read from the environment (e.g. a test schema). */
  pg?: Partial<PgSettings>;
}

@Global()
@Module({})
class CoreModule {
  static forRoot(options: AppOptions): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        Db,
        { provide: MAILER, useValue: options.mailer ?? consoleMailer },
        { provide: CLOCK, useValue: options.clock ?? (() => Date.now()) },
        { provide: APP_URL, useValue: options.appUrl ?? process.env.APP_URL ?? 'http://localhost:5173' },
      ],
      exports: [Db, MAILER, CLOCK, APP_URL],
    };
  }
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions, pg: PgSettings): DynamicModule {
    return {
      module: AppModule,
      imports: [
        TypeOrmModule.forRoot({ ...dataSourceOptions(pg), retryAttempts: 2, retryDelay: 2000 }),
        CoreModule.forRoot(options),
        AuthModule,
        OrdersModule,
        SharingModule,
        FriendsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    };
  }
}
