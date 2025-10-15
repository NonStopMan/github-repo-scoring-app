import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RedisModule } from '@songkeys/nestjs-redis';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE, APP_GUARD } from '@nestjs/core';

// Configuration
import { appConfig, redisConfig, validate } from './config';
import { BaselineConfigModule } from './config/baseline-config.module';

// Modules
import { RepositoriesModule } from './modules/repositories/repositories.module';
import { GitHubModule } from './services/github/github.module';
import { ScoringModule } from './services/scoring/scoring.module';
import { CacheModule } from './services/cache/cache.module';

// Common
import {
  HttpExceptionFilter,
  LoggingInterceptor,
  CustomValidationPipe,
  RequestIdMiddleware,
  CorsMiddleware,
  RateLimitGuard,
} from './common';

// App
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, redisConfig],
      validate,
      envFilePath: ['.env.local', '.env'],
    }),

    // Redis
    RedisModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        config: configService.get('redis'),
      }),
      inject: [ConfigService],
    }),

    // Feature modules
    BaselineConfigModule,
    RepositoriesModule,
    GitHubModule,
    ScoringModule,
    CacheModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,

    // Global exception filter
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },

    // Global logging interceptor
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },

    // Global validation pipe
    {
      provide: APP_PIPE,
      useClass: CustomValidationPipe,
    },

    // Global rate limiting guard
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware, CorsMiddleware).forRoutes('*');
  }
}
