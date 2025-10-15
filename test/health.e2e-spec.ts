import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanupRedis } from './test-helper';

describe('Health Endpoints (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await cleanupRedis(app);
    await app.close();
  });

  describe('GET /', () => {
    it('should return API information', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('name');
          expect(res.body).toHaveProperty('version');
          expect(res.body).toHaveProperty('description');
          expect(res.body).toHaveProperty('documentation');
          expect(res.body).toHaveProperty('endpoints');
          expect(res.body.name).toBe('GitHub Repository Scorer API');
          expect(res.body.documentation).toBe('/api/docs');
        });
    });

    it('should include endpoint information', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.body.endpoints).toHaveProperty('health');
          expect(res.body.endpoints).toHaveProperty('repositories');
        });
    });

    it('should return JSON content type', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect('Content-Type', /json/);
    });
  });

  describe('GET /health', () => {
    it('should return basic health status', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('status');
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('uptime');
          expect(res.body).toHaveProperty('environment');
          expect(res.body.status).toBe('ok');
          expect(typeof res.body.uptime).toBe('number');
          expect(res.body.uptime).toBeGreaterThan(0);
        });
    });

    it('should return valid ISO timestamp', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          const timestamp = new Date(res.body.timestamp);
          expect(timestamp).toBeInstanceOf(Date);
          expect(timestamp.toString()).not.toBe('Invalid Date');
          expect(res.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        });
    });

    it('should include environment information', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.body.environment).toBeDefined();
          expect(typeof res.body.environment).toBe('string');
        });
    });

    it('should have X-Request-Id header', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
        });
    });
  });

  describe('GET /health/detailed', () => {
    it('should return detailed health status', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('status');
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('uptime');
          expect(res.body).toHaveProperty('environment');
          expect(res.body).toHaveProperty('dependencies');
          expect(res.body).toHaveProperty('cache');
          expect(res.body).toHaveProperty('memory');
        });
    });

    it('should include Redis dependency status', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          expect(res.body.dependencies).toHaveProperty('redis');
          expect(res.body.dependencies.redis).toHaveProperty('status');
          expect(res.body.dependencies.redis.status).toBe('ok');
        });
    });

    it('should include baseline configuration status', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          expect(res.body.dependencies).toHaveProperty('baselines');
          expect(res.body.dependencies.baselines).toHaveProperty('status');
          expect(res.body.dependencies.baselines).toHaveProperty('data');
        });
    });

    it('should include cache statistics', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          expect(res.body.cache).toHaveProperty('keys');
          expect(res.body.cache).toHaveProperty('memoryUsed');
          expect(res.body.cache).toHaveProperty('hitRate');
          expect(typeof res.body.cache.keys).toBe('number');
        });
    });

    it('should include memory usage', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          expect(res.body.memory).toHaveProperty('used');
          expect(res.body.memory).toHaveProperty('total');
          expect(res.body.memory).toHaveProperty('unit');
          expect(res.body.memory.unit).toBe('MB');
          expect(typeof res.body.memory.used).toBe('number');
          expect(typeof res.body.memory.total).toBe('number');
          expect(res.body.memory.used).toBeGreaterThan(0);
        });
    });

    it('should report overall status based on dependencies', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          const allDepsHealthy =
            res.body.dependencies.redis.status === 'ok' &&
            res.body.dependencies.baselines.status === 'ok';

          if (allDepsHealthy) {
            expect(res.body.status).toBe('ok');
          } else {
            expect(res.body.status).toBe('degraded');
          }
        });
    });
  });

  describe('Health endpoint response times', () => {
    it('should respond quickly to basic health check', async () => {
      const startTime = Date.now();
      await request(app.getHttpServer()).get('/health').expect(200);
      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(100); // Should respond in < 100ms
    });

    it('should respond reasonably to detailed health check', async () => {
      const startTime = Date.now();
      await request(app.getHttpServer()).get('/health/detailed').expect(200);
      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(1000); // Should respond in < 1s
    });
  });

  describe('Health endpoint consistency', () => {
    it('should return consistent data structure on multiple calls', async () => {
      const responses = await Promise.all([
        request(app.getHttpServer()).get('/health'),
        request(app.getHttpServer()).get('/health'),
        request(app.getHttpServer()).get('/health'),
      ]);

      const bodies = responses.map((r) => r.body);
      expect(bodies[0]).toHaveProperty('status');
      expect(bodies[1]).toHaveProperty('status');
      expect(bodies[2]).toHaveProperty('status');

      // All should have ok status
      expect(bodies.every((b) => b.status === 'ok')).toBe(true);
    });
  });
});
