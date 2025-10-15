/* eslint-disable @typescript-eslint/no-unsafe-call  */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { InjectRedis } from '@songkeys/nestjs-redis';
import Redis from 'ioredis';
import { Request } from 'express';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(@InjectRedis() private readonly redis: Redis) {
    // Use higher limits in test environment
    const isTest = process.env.NODE_ENV === 'test';
    this.maxRequests = isTest ? 10000 : 100; // Max requests per window
    this.windowMs = isTest ? 60 * 60 * 1000 : 60 * 1000; // 1 hour in tests, 1 minute in prod
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const key = this.generateKey(request);

    try {
      const current = await this.redis.incr(key);

      if (current === 1) {
        // First request in window, set expiry
        await this.redis.pexpire(key, this.windowMs);
      }

      if (current > this.maxRequests) {
        const ttl = await this.redis.pttl(key);

        this.logger.warn(
          `Rate limit exceeded for ${request.ip} - ${current}/${this.maxRequests}`,
        );

        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: 'Too many requests',
            retryAfter: Math.ceil(ttl / 1000),
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // Add rate limit headers
      const response = context.switchToHttp().getResponse();
      const ttl = await this.redis.pttl(key);
      response.setHeader('X-RateLimit-Limit', this.maxRequests);
      response.setHeader('X-RateLimit-Remaining', this.maxRequests - current);
      response.setHeader(
        'X-RateLimit-Reset',
        Math.ceil((ttl > 0 ? ttl : this.windowMs) / 1000),
      );

      return true;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error('Rate limit check failed', error);
      // Allow request on Redis errors
      return true;
    }
  }

  private generateKey(request: Request): string {
    const ip = request.ip || 'unknown';
    return `rate-limit:${ip}`;
  }
}
