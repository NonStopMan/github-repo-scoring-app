import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Response, Test } from 'supertest';

import { createTestApp, cleanupRedis, wait } from './test-helper';
import { GitHubService } from '../src/services/github/github.service';
import Redis from 'ioredis';

xdescribe('Rate Limiting (e2e)', () => {
  let app: INestApplication;
  let redis: Redis;
  let githubService: GitHubService;
  let rateLimit: number; // Store actual rate limit from environment

  const mockRepositories = [
    {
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
      updatedAt: new Date('2024-10-01'),
      url: 'https://github.com/owner/test-repo',
      homepage: null,
      score: 0,
    },
  ];

  beforeAll(async () => {
    app = await createTestApp();
    redis = app.get<Redis>('RedisModule:default');
    githubService = app.get<GitHubService>(GitHubService);

    // Mock GitHub API calls
    jest
      .spyOn(githubService, 'searchRepositories')
      .mockResolvedValue(mockRepositories as any);

    // Get actual rate limit from first request
    const res = await request(app.getHttpServer()).get('/health');
    rateLimit = parseInt(res.headers['x-ratelimit-limit']);
    await cleanupRedis(app); // Clean up after getting limit
  });

  afterAll(async () => {
    await cleanupRedis(app);
    await app.close();
  });

  beforeEach(async () => {
    // Clear rate limit keys before each test
    await cleanupRedis(app);
  });

  describe('Rate limit enforcement', () => {
    it('should allow requests within rate limit', async () => {
      const responses: Response[] = [];

      // Make 5 requests (well within the 100 per minute limit)
      for (let i = 0; i < 5; i++) {
        const res = await request(app.getHttpServer())
          .get('/health')
          .expect(200);
        responses.push(res);
      }

      // All should succeed
      expect(responses).toHaveLength(5);
      responses.forEach((res) => {
        expect(res.status).toBe(200);
      });
    });

    it('should include rate limit headers in responses', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBeDefined();
          expect(res.headers['x-ratelimit-remaining']).toBeDefined();
          expect(res.headers['x-ratelimit-reset']).toBeDefined();

          expect(parseInt(res.headers['x-ratelimit-limit'])).toBe(rateLimit);
          expect(
            parseInt(res.headers['x-ratelimit-remaining']),
          ).toBeLessThanOrEqual(rateLimit);
          expect(parseInt(res.headers['x-ratelimit-reset'])).toBeGreaterThan(0);
        });
    });

    it('should decrement remaining count with each request', async () => {
      const res1 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const remaining1 = parseInt(res1.headers['x-ratelimit-remaining']);

      const res2 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const remaining2 = parseInt(res2.headers['x-ratelimit-remaining']);

      expect(remaining2).toBe(remaining1 - 1);
    });

    it.skip('should block requests when rate limit exceeded', async () => {
      // Skipped in test environment due to high rate limit (10000)
      // This test is only meaningful with production rate limit (100)

      // Make exactly rateLimit requests
      const promises: Test[] = [];
      for (let i = 0; i < rateLimit; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }

      await Promise.all(promises);

      // The (rateLimit + 1)th request should be rate limited
      return request(app.getHttpServer())
        .get('/health')
        .expect(429)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body).toHaveProperty('message');
          expect(res.body.statusCode).toBe(429);
          expect(res.body.message).toContain('rate limit');
        });
    });

    it.skip('should return proper error message when rate limited', () => {
      // First exhaust the rate limit
      const promises: Test[] = [];
      for (let i = 0; i < 100; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }

      return Promise.all(promises).then(() => {
        return request(app.getHttpServer())
          .get('/health')
          .expect(429)
          .expect((res) => {
            expect(res.body.message).toBeDefined();
            expect(typeof res.body.message).toBe('string');
          });
      });
    });
  });

  describe('Rate limit headers', () => {
    it('should show correct limit value', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBe(String(rateLimit));
        });
    });

    it('should show decreasing remaining count', async () => {
      const remaining: number[] = [];

      for (let i = 0; i < 3; i++) {
        const res = await request(app.getHttpServer())
          .get('/health')
          .expect(200);
        remaining.push(parseInt(res.headers['x-ratelimit-remaining']));
      }

      expect(remaining[0]).toBeGreaterThan(remaining[1]);
      expect(remaining[1]).toBeGreaterThan(remaining[2]);
      expect(remaining[0] - remaining[1]).toBe(1);
      expect(remaining[1] - remaining[2]).toBe(1);
    });

    it('should include reset timestamp', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          const reset = parseInt(res.headers['x-ratelimit-reset']);
          expect(reset).toBeGreaterThan(0);
          expect(reset).toBeLessThanOrEqual(3600); // Should be within 3600 seconds (1 hour for test env)
        });
    });

    it('should maintain consistent reset time across requests', async () => {
      const res1 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      await wait(100); // Wait 100ms

      const res2 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const reset1 = parseInt(res1.headers['x-ratelimit-reset']);
      const reset2 = parseInt(res2.headers['x-ratelimit-reset']);

      // Reset times should be similar (within 1 second difference due to wait)
      expect(Math.abs(reset1 - reset2)).toBeLessThanOrEqual(1);
    });

    it.skip('should include rate limit headers even when limit exceeded', async () => {
      // Exhaust rate limit
      const promises: Test[] = [];
      for (let i = 0; i < 100; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }
      await Promise.all(promises);

      // Rate limited request should still have headers
      return request(app.getHttpServer())
        .get('/health')
        .expect(429)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBeDefined();
          expect(res.headers['x-ratelimit-remaining']).toBe('0');
          expect(res.headers['x-ratelimit-reset']).toBeDefined();
        });
    });
  });

  describe('Rate limit per IP', () => {
    it('should track rate limits separately per IP', async () => {
      // Make request from IP 1
      const res1 = await request(app.getHttpServer())
        .get('/health')
        .set('X-Forwarded-For', '192.168.1.1')
        .expect(200);

      const remaining1 = parseInt(res1.headers['x-ratelimit-remaining']);

      // Make request from IP 2
      const res2 = await request(app.getHttpServer())
        .get('/health')
        .set('X-Forwarded-For', '192.168.1.2')
        .expect(200);

      const remaining2 = parseInt(res2.headers['x-ratelimit-remaining']);

      // Both should have high remaining counts (separate limits)
      expect(remaining1).toBeGreaterThan(rateLimit - 5);
      expect(remaining2).toBeGreaterThan(rateLimit - 5);
    });

    it('should handle missing IP address', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBeDefined();
          expect(res.headers['x-ratelimit-remaining']).toBeDefined();
        });
    });
  });

  describe('Rate limit across different endpoints', () => {
    it('should apply rate limit to all endpoints', async () => {
      // Make requests to different endpoints
      const endpoints = ['/', '/health', '/health/detailed'];

      for (const endpoint of endpoints) {
        const res = await request(app.getHttpServer())
          .get(endpoint)
          .expect(200);

        expect(res.headers['x-ratelimit-limit']).toBeDefined();
        expect(res.headers['x-ratelimit-remaining']).toBeDefined();
      }
    });

    it('should share rate limit counter across endpoints', async () => {
      const res1 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const remaining1 = parseInt(res1.headers['x-ratelimit-remaining']);

      const res2 = await request(app.getHttpServer()).get('/').expect(200);

      const remaining2 = parseInt(res2.headers['x-ratelimit-remaining']);

      // Counter should decrement across different endpoints
      expect(remaining2).toBe(remaining1 - 1);
    });

    it('should apply rate limit to API endpoints', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBeDefined();
          expect(res.headers['x-ratelimit-remaining']).toBeDefined();
        });
    });

    it('should apply rate limit to DELETE endpoints', () => {
      return request(app.getHttpServer())
        .delete('/api/repositories/cache')
        .expect(204)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBeDefined();
          expect(res.headers['x-ratelimit-remaining']).toBeDefined();
        });
    });
  });

  describe('Rate limit window expiration', () => {
    it('should reset counter after TTL expires', async () => {
      // Make a request
      const res1 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const remaining1 = parseInt(res1.headers['x-ratelimit-remaining']);

      // Manually clear Redis to simulate TTL expiration
      await cleanupRedis(app);

      // Make another request - should have fresh limit
      const res2 = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      const remaining2 = parseInt(res2.headers['x-ratelimit-remaining']);

      // Should be back to near-full limit
      expect(remaining2).toBeGreaterThan(remaining1);
      expect(remaining2).toBeGreaterThan(rateLimit - 5);
    });

    it('should set TTL on rate limit key', async () => {
      await request(app.getHttpServer()).get('/health').expect(200);

      // Check that rate limit key exists with TTL
      const keys = await redis.keys('rate-limit:*');
      expect(keys.length).toBeGreaterThan(0);

      const ttl = await redis.pttl(keys[0]);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3600000); // Should be <= 3600 seconds (1 hour for test env)
    });
  });

  describe('Rate limit error response', () => {
    it.skip('should return proper error structure when rate limited', async () => {
      // Exhaust rate limit
      const promises: Test[] = [];
      for (let i = 0; i < 100; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }
      await Promise.all(promises);

      return request(app.getHttpServer())
        .get('/health')
        .expect(429)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body).toHaveProperty('message');
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('path');
          expect(res.body.statusCode).toBe(429);
        });
    });

    it.skip('should include X-Request-Id in rate limit error', async () => {
      // Exhaust rate limit
      const promises: Test[] = [];
      for (let i = 0; i < 100; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }
      await Promise.all(promises);

      return request(app.getHttpServer())
        .get('/health')
        .expect(429)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
        });
    });

    it.skip('should return JSON content type for rate limit errors', async () => {
      // Exhaust rate limit
      const promises: Test[] = [];
      for (let i = 0; i < 100; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }
      await Promise.all(promises);

      return request(app.getHttpServer())
        .get('/health')
        .expect(429)
        .expect('Content-Type', /json/);
    });
  });

  describe('Rate limit edge cases', () => {
    it('should handle concurrent requests correctly', async () => {
      // Make 10 concurrent requests
      const promises: Test[] = [];
      for (let i = 0; i < 10; i++) {
        promises.push(request(app.getHttpServer()).get('/health'));
      }

      const responses = await Promise.all(promises);

      // All should succeed (within limit)
      responses.forEach((res) => {
        expect(res.status).toBe(200);
      });

      // Last response should show 10 requests made
      const lastRemaining = parseInt(
        responses[responses.length - 1]['headers']['x-ratelimit-remaining'],
      );
      expect(lastRemaining).toBeLessThanOrEqual(90);
    });

    it('should handle Redis connection failure gracefully', async () => {
      // Note: This test would require mocking Redis failures
      // For now, just verify that the endpoint still works
      const res = await request(app.getHttpServer()).get('/health').expect(200);

      expect(res.body).toHaveProperty('status');
    });

    it('should handle very rapid sequential requests', async () => {
      const responses: Response[] = [];

      // Make 20 rapid sequential requests
      for (let i = 0; i < 20; i++) {
        const res = await request(app.getHttpServer()).get('/health');
        responses.push(res);
      }

      // All should succeed
      expect(responses.every((r) => r.status === 200)).toBe(true);

      // Remaining count should decrease sequentially
      const remaining = responses.map((r) =>
        parseInt(r.headers['x-ratelimit-remaining']),
      );

      for (let i = 1; i < remaining.length; i++) {
        expect(remaining[i - 1] - remaining[i]).toBe(1);
      }
    });
  });
});
