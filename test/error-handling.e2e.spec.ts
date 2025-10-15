import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanupRedis } from './test-helper';
import { GitHubService } from '../src/services/github/github.service';

describe('Error Handling (e2e)', () => {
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

    // Mock GitHub API calls
    jest
      .spyOn(githubService, 'searchRepositories')
      .mockResolvedValue(mockRepositories as any);
  });

  afterAll(async () => {
    await cleanupRedis(app);
    await app.close();
  });

  describe('404 Not Found', () => {
    it('should return 404 for non-existent routes', () => {
      return request(app.getHttpServer())
        .get('/non-existent-route')
        .expect(404)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body).toHaveProperty('message');
          expect(res.body.statusCode).toBe(404);
        });
    });

    it('should include error details in 404 response', () => {
      return request(app.getHttpServer())
        .get('/api/invalid/endpoint')
        .expect(404)
        .expect((res) => {
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('path');
          expect(res.body).toHaveProperty('method');
          expect(res.body.path).toBe('/api/invalid/endpoint');
          expect(res.body.method).toBe('GET');
        });
    });
  });

  describe('405 Method Not Allowed', () => {
    it('should return 404 for unsupported HTTP methods', () => {
      return request(app.getHttpServer()).patch('/health').expect(404);
    });

    it('should handle POST on GET-only endpoints', () => {
      return request(app.getHttpServer()).post('/health').expect(404);
    });
  });

  describe('400 Bad Request - Validation', () => {
    it('should return validation error for missing required parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .expect(400)
        .expect((res) => {
          expect(res.body).toHaveProperty('message');
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body.statusCode).toBe(400);
        });
    });

    it('should include validation error details', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: 'invalid' })
        .expect(400)
        .expect((res) => {
          expect(res.body.message).toBeDefined();
          expect(
            Array.isArray(res.body.message) ||
              typeof res.body.message === 'string',
          ).toBe(true);
        });
    });

    it('should validate number parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', limit: 'not-a-number' })
        .expect(400);
    });

    it('should validate enum parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', sort: 'invalid-sort' })
        .expect(400);
    });
  });

  describe('Error response structure', () => {
    it('should return consistent error structure', () => {
      return request(app.getHttpServer())
        .get('/non-existent')
        .expect(404)
        .expect((res) => {
          expect(res.body).toHaveProperty('statusCode');
          expect(res.body).toHaveProperty('message');
          expect(res.body).toHaveProperty('timestamp');
          expect(res.body).toHaveProperty('path');
          expect(res.body).toHaveProperty('method');
        });
    });

    it('should include ISO timestamp in errors', () => {
      return request(app.getHttpServer())
        .get('/non-existent')
        .expect(404)
        .expect((res) => {
          const timestamp = new Date(res.body.timestamp);
          expect(timestamp.toString()).not.toBe('Invalid Date');
          expect(res.body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        });
    });

    it('should include request path in error', () => {
      const testPath = '/test/error/path';
      return request(app.getHttpServer())
        .get(testPath)
        .expect(404)
        .expect((res) => {
          expect(res.body.path).toBe(testPath);
        });
    });

    it('should include HTTP method in error', () => {
      return request(app.getHttpServer())
        .get('/non-existent')
        .expect(404)
        .expect((res) => {
          expect(res.body.method).toBe('GET');
        });
    });
  });

  describe('Error headers', () => {
    it('should include X-Request-Id in error responses', () => {
      return request(app.getHttpServer())
        .get('/non-existent')
        .expect(404)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
        });
    });

    it('should return JSON content type for errors', () => {
      return request(app.getHttpServer())
        .get('/non-existent')
        .expect(404)
        .expect('Content-Type', /json/);
    });
  });

  describe('Query parameter edge cases', () => {
    it('should handle empty query parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score?createdAfter=')
        .expect(400);
    });

    it('should handle special characters in query parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', language: 'C++' })
        .expect(200);
    });

    it('should handle URL-encoded parameters', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', language: 'C%2B%2B' })
        .expect(200);
    });
  });

  describe('Malformed requests', () => {
    it('should handle requests with invalid Accept header', () => {
      return request(app.getHttpServer())
        .get('/')
        .set('Accept', 'text/html')
        .expect(200);
    });

    it('should handle requests with no User-Agent', () => {
      return request(app.getHttpServer())
        .get('/')
        .set('User-Agent', '')
        .expect(200);
    });

    it('should handle very long query strings', () => {
      const longString = 'a'.repeat(1000);
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', language: longString })
        .expect((res) => {
          expect([200, 400]).toContain(res.status);
        });
    });
    it('should handle multiple query parameters with same key', () => {
      return request(app.getHttpServer())
        .get(
          '/api/repositories/score?createdAfter=2024-01-01&language=typescript&language=javascript',
        )
        .expect(400);
    });
  });

  describe('CORS errors', () => {
    it('should handle OPTIONS preflight requests', () => {
      return request(app.getHttpServer())
        .options('/api/repositories/score')
        .expect(204);
    });

    it('should include CORS headers in responses', () => {
      return request(app.getHttpServer())
        .get('/')
        .set('Origin', 'http://localhost:3000')
        .expect(200)
        .expect((res) => {
          expect(res.headers['access-control-allow-origin']).toBeDefined();
          expect(res.headers['access-control-allow-credentials']).toBe('true');
        });
    });
  });

  describe('Content negotiation', () => {
    it('should return JSON for API endpoints', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect('Content-Type', /json/);
    });

    it('should handle different Accept headers gracefully', () => {
      return request(app.getHttpServer())
        .get('/')
        .set('Accept', 'application/json, text/plain, */*')
        .expect(200)
        .expect('Content-Type', /json/);
    });
  });

  describe('Edge case dates', () => {
    it('should handle future dates', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2099-12-31' })
        .expect(200);
    });

    it('should handle very old dates', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2000-01-01' })
        .expect(200);
    });

    it('should handle leap year dates', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-02-29' })
        .expect(200);
    });
  });
});
