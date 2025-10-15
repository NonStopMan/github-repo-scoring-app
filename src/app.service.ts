import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRedis } from '@songkeys/nestjs-redis';
import Redis from 'ioredis';
import { BaselineConfigService } from './config/baseline-config.service';
import { CacheService } from './services/cache/cache.service';

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRedis() private readonly redis: Redis,
    private readonly baselineConfig: BaselineConfigService,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Basic health check
   */
  getHealthStatus() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: this.configService.get<string>('app.nodeEnv'),
    };
  }

  /**
   * Detailed health check with dependencies
   */
  async getDetailedHealthStatus() {
    const redisHealth = await this.checkRedis();
    const baselineHealth = await this.checkBaselines();
    const cacheStats = await this.cacheService.getStats();

    const isHealthy =
      redisHealth.status === 'ok' && baselineHealth.status === 'ok';

    return {
      status: isHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: this.configService.get<string>('app.nodeEnv'),
      dependencies: {
        redis: redisHealth,
        baselines: baselineHealth,
      },
      cache: cacheStats,
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
        unit: 'MB',
      },
    };
  }

  /**
   * Check Redis connection
   */
  private async checkRedis() {
    try {
      await this.redis.ping();
      return {
        status: 'ok',
        message: 'Redis is connected',
      };
    } catch (error) {
      this.logger.error('Redis health check failed', error);
      return {
        status: 'error',
        message: 'Redis connection failed',
      };
    }
  }

  /**
   * Check baseline configuration
   */
  private async checkBaselines() {
    try {
      const baselines = await this.baselineConfig.getBaselines();
      const cacheInfo = await this.baselineConfig.getCacheInfo();

      return {
        status: 'ok',
        message: 'Baselines available',
        data: {
          maxStars: baselines.maxStars,
          maxForks: baselines.maxForks,
          source: baselines.source,
          cached: cacheInfo.exists,
          ttl: cacheInfo.ttl,
        },
      };
    } catch (error) {
      this.logger.error('Baseline health check failed', error);
      return {
        status: 'error',
        message: 'Failed to fetch baselines',
      };
    }
  }
}
