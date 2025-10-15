import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRedis } from '@songkeys/nestjs-redis';
import Redis from 'ioredis';
import { RepositorySearchCriteria } from '../../modules/repositories/interfaces/repository.interface';

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly cacheTtl: number;
  private readonly cachePrefix = 'repositories:';

  constructor(
    private readonly configService: ConfigService,
    @InjectRedis() private readonly redis: Redis,
  ) {
    this.cacheTtl = this.configService.get<number>('app.queryCacheTtl', 3600);
  }

  /**
   * Build cache key from search criteria
   */
  buildCacheKey(criteria: RepositorySearchCriteria): string {
    const dateStr = criteria.createdAfter.toISOString().split('T')[0];
    const language = criteria.language || 'all';
    const limit = criteria.limit || 30;
    const sort = criteria.sort || 'stars';

    return `${this.cachePrefix}${dateStr}:${language}:${limit}:${sort}`;
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    try {
      const cached = await this.redis.get(key);

      if (!cached) {
        return null;
      }

      const parsed = JSON.parse(cached);

      // Convert date strings back to Date objects
      if (Array.isArray(parsed)) {
        return parsed.map((item) => this.reviveDates(item)) as T;
      }

      return this.reviveDates(parsed) as T;
    } catch (error) {
      this.logger.error(`Failed to get from cache: ${key}`, error);
      return null;
    }
  }

  /**
   * Set value in cache
   */
  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    try {
      const actualTtl = ttl || this.cacheTtl;
      await this.redis.setex(key, actualTtl, JSON.stringify(value));
      this.logger.debug(`Cached: ${key} (TTL: ${actualTtl}s)`);
    } catch (error) {
      this.logger.error(`Failed to set cache: ${key}`, error);
    }
  }

  /**
   * Delete specific cache key
   */
  async delete(key: string): Promise<void> {
    try {
      await this.redis.del(key);
      this.logger.debug(`Deleted cache: ${key}`);
    } catch (error) {
      this.logger.error(`Failed to delete cache: ${key}`, error);
    }
  }

  /**
   * Clear all caches matching pattern
   */
  async clearAll(pattern: string): Promise<void> {
    try {
      const keys = await this.redis.keys(pattern);

      if (keys.length === 0) {
        this.logger.debug('No cache keys found to clear');
        return;
      }

      await this.redis.del(...keys);
      this.logger.log(`Cleared ${keys.length} cache keys matching: ${pattern}`);
    } catch (error) {
      this.logger.error(`Failed to clear caches: ${pattern}`, error);
    }
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<{
    keys: number;
    memoryUsed: string;
    hitRate: number;
  }> {
    try {
      const info = await this.redis.info('stats');
      const keys = await this.redis.dbsize();

      // Parse stats from info string
      const statsMatch = info.match(
        /keyspace_hits:(\d+)\nkeyspace_misses:(\d+)/,
      );
      let hitRate = 0;

      if (statsMatch) {
        const hits = parseInt(statsMatch[1]);
        const misses = parseInt(statsMatch[2]);
        hitRate = hits + misses > 0 ? hits / (hits + misses) : 0;
      }

      const memoryInfo = await this.redis.info('memory');
      const memoryMatch = memoryInfo.match(/used_memory_human:(.+)/);
      const memoryUsed = memoryMatch ? memoryMatch[1].trim() : 'N/A';

      return {
        keys,
        memoryUsed,
        hitRate: Math.round(hitRate * 100) / 100,
      };
    } catch (error) {
      this.logger.error('Failed to get cache stats', error);
      return { keys: 0, memoryUsed: 'N/A', hitRate: 0 };
    }
  }

  /**
   * Check if cache key exists
   */
  async exists(key: string): Promise<boolean> {
    try {
      const result = await this.redis.exists(key);
      return result === 1;
    } catch (error) {
      this.logger.error(`Failed to check cache existence: ${key}`, error);
      return false;
    }
  }

  /**
   * Get TTL for a cache key
   */
  async getTtl(key: string): Promise<number> {
    try {
      return await this.redis.ttl(key);
    } catch (error) {
      this.logger.error(`Failed to get TTL: ${key}`, error);
      return -1;
    }
  }

  /**
   * Revive date strings back to Date objects
   */
  private reviveDates(obj: any): any {
    if (obj === null || obj === undefined) return obj;

    if (typeof obj === 'string') {
      // Check if it's an ISO date string
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(obj)) {
        return new Date(obj);
      }
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map((item) => this.reviveDates(item));
    }

    if (typeof obj === 'object') {
      const revived: any = {};
      for (const key in obj) {
        if (key === 'createdAt' || key === 'updatedAt' || key === 'fetchedAt') {
          revived[key] = new Date(obj[key]);
        } else {
          revived[key] = this.reviveDates(obj[key]);
        }
      }
      return revived;
    }

    return obj;
  }
}
