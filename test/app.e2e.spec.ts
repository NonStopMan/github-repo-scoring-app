import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ConfigService } from '@nestjs/config';
import { createTestApp, cleanupRedis } from './test-helper';
import { GitHubService } from '../src/services/github/github.service';

describe('Application (e2e)', () => {
  let app: INestApplication;
  let githubService: GitHubService;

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
    githubService = app.get<GitHubService>(GitHubService);

    // Mock GitHub API calls for tests that need repository data
    jest
      .spyOn(githubService, 'searchRepositories')
      .mockResolvedValue(mockRepositories as any);
  });

  afterAll(async () => {
    await cleanupRedis(app);
    await app.close();
    // jest.restoreAllMocks();
  });

  describe('Application bootstrap', () => {
    it('should start the application successfully', () => {
      expect(app).toBeDefined();
      expect(app.getHttpServer()).toBeDefined();
    });

    it('should have all required modules loaded', () => {
      expect(app.get(ConfigService)).toBeDefined();
      expect(app.get('RedisModule:default')).toBeDefined();
    });
  });

  describe('Root endpoint', () => {
    it('should return API information', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('name');
          expect(res.body).toHaveProperty('version');
          expect(res.body).toHaveProperty('description');
          expect(res.body.name).toBe('GitHub Repository Scorer API');
        });
    });

    it('should return JSON content type', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect('Content-Type', /json/);
    });

    it('should include X-Request-Id header', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
        });
    });
  });

  describe('Global middleware and interceptors', () => {
    it('should attach request ID to all responses', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
          expect(typeof res.headers['x-request-id']).toBe('string');
          expect(res.headers['x-request-id'].length).toBeGreaterThan(0);
        });
    });

    it('should preserve custom request ID if provided', () => {
      const customId = 'test-custom-request-id';
      return request(app.getHttpServer())
        .get('/health')
        .set('X-Request-Id', customId)
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBe(customId);
        });
    });

    it('should apply CORS headers', () => {
      return request(app.getHttpServer())
        .get('/health')
        .set('Origin', 'http://localhost:3000')
        .expect(200)
        .expect((res) => {
          expect(res.headers['access-control-allow-origin']).toBeDefined();
          expect(res.headers['access-control-allow-credentials']).toBe('true');
        });
    });

    it('should apply rate limiting headers', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-ratelimit-limit']).toBeDefined();
          expect(res.headers['x-ratelimit-remaining']).toBeDefined();
          expect(res.headers['x-ratelimit-reset']).toBeDefined();
        });
    });

    it('should transform successful responses', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('name');
          expect(res.body).toHaveProperty('version');
        });
    });
  });

  describe('Global exception filter', () => {
    it('should format 404 errors consistently', () => {
      return request(app.getHttpServer())
        .get('/non-existent-endpoint')
        .expect(404)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body).toHaveProperty('message');
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('path');
          expect(res.body).toHaveProperty('method');
          expect(res.body.statusCode).toBe(404);
        });
    });

    it('should include request context in errors', () => {
      return request(app.getHttpServer())
        .get('/invalid-path')
        .expect(404)
        .expect((res) => {
          expect(res.body.path).toBe('/invalid-path');
          expect(res.body.method).toBe('GET');
          expect(res.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        });
    });

    it('should include X-Request-Id in error responses', () => {
      return request(app.getHttpServer())
        .get('/non-existent')
        .expect(404)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
        });
    });
  });

  describe('Global validation', () => {
    it('should validate query parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .expect(400)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body).toHaveProperty('message');
          expect(res.body.statusCode).toBe(400);
        });
    });

    it('should provide detailed validation errors', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: 'invalid-date', limit: 'not-a-number' })
        .expect(400)
        .expect((res) => {
          expect(res.body.message).toBeDefined();
        });
    });

    it('should accept valid query parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', limit: 10 })
        .expect(200);
    });
  });

  describe('Application health', () => {
    it('should respond to health checks', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('status');
          expect(res.body.status).toBe('ok');
        });
    });

    it('should provide detailed health information', () => {
      return request(app.getHttpServer())
        .get('/health/detailed')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('status');
          expect(res.body).toHaveProperty('dependencies');
          expect(res.body).toHaveProperty('cache');
          expect(res.body).toHaveProperty('memory');
        });
    });
  });

  describe('API documentation', () => {
    it('should indicate documentation endpoint in root response', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('documentation');
          expect(res.body.documentation).toBe('/api/docs');
        });
    });

    it('should list available endpoints', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('endpoints');
          expect(res.body.endpoints).toHaveProperty('health');
          expect(res.body.endpoints).toHaveProperty('repositories');
        });
    });
  });

  describe('Security headers', () => {
    it('should not expose sensitive server information', () => {
      return request(app.getHttpServer())
        .get('/')
        .expect(200)
        .expect((res) => {
          // Check that we don't expose unnecessary headers
          expect(res.headers['x-powered-by']).toBeUndefined();
        });
    });

    it('should handle CORS properly', () => {
      return request(app.getHttpServer())
        .options('/api/repositories/score')
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'GET')
        .expect(204);
    });
  });
});
