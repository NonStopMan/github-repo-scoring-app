import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import Redis from 'ioredis';
import helmet from 'helmet';
import { GitHubService } from 'src/services/github/github.service';

/**
 * Create and configure a test application instance
 */
export async function createTestApp(): Promise<INestApplication> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
    providers: [GitHubService],
  }).compile();

  const app = moduleFixture.createNestApplication();

  // Apply the same configuration as main.ts

  // Global prefix
  app.setGlobalPrefix('api', {
    exclude: ['/', 'health', 'health/detailed'],
  });

  // Security
  app.use(helmet());

  // CORS
  app.enableCors({
    origin: '*',
    credentials: true,
  });

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  await app.init();
  return app;
}

/**
 * Clean up Redis data after tests
 */
export async function cleanupRedis(app: INestApplication): Promise<void> {
  try {
    const redis = app.get<Redis>('RedisModule:default');
    if (redis) {
      // Clear test data
      const keys = await redis.keys('*');
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    }
  } catch (error) {
    console.warn('Redis cleanup failed:', error);
  }
}

/**
 * Wait for a specified amount of time
 */
export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Generate test data for repositories
 */
export function generateMockRepository(overrides: any = {}) {
  return {
    name: 'test-repo',
    fullName: 'owner/test-repo',
    owner: 'owner',
    description: 'Test repository',
    stars: 1000,
    forks: 200,
    watchers: 50,
    openIssues: 10,
    language: 'TypeScript',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date(),
    url: 'https://github.com/owner/test-repo',
    homepage: null,
    score: 0.75,
    ...overrides,
  };
}
