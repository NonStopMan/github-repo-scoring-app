import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, cleanupRedis } from './test-helper';
import { GitHubService } from '../src/services/github/github.service';

describe('Repositories Endpoints (e2e)', () => {
  let app: INestApplication;
  let githubService: GitHubService;

  const mockRepositories = [
    {
      name: 'test-repo-1',
      fullName: 'owner/test-repo-1-e2e',
      owner: { login: 'owner' },
      description: 'Test repository 1',
      stargazers_count: 15000,
      forks_count: 3000,
      watchers_count: 500,
      open_issues_count: 100,
      language: 'TypeScript',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-10-01T00:00:00Z',
      html_url: 'https://github.com/owner/test-repo-1',
      homepage: 'https://test-repo-1.com',
    },
    {
      name: 'test-repo-2',
      fullName: 'owner/test-repo-2',
      owner: { login: 'owner' },
      description: 'Test repository 2',
      stargazers_count: 5000,
      forks_count: 1000,
      watchers_count: 200,
      open_issues_count: 50,
      language: 'JavaScript',
      created_at: '2024-02-01T00:00:00Z',
      updated_at: '2024-09-01T00:00:00Z',
      html_url: 'https://github.com/owner/test-repo-2',
      homepage: null,
    },
  ];

  beforeAll(async () => {
    app = await createTestApp();
    githubService = app.get<GitHubService>(GitHubService);

    if (!githubService) {
      throw new Error('GitHubService not found in the application context');
    }
    // Mock GitHub API calls
    jest
      .spyOn(githubService, 'searchRepositories')
      .mockResolvedValue(mockRepositories as any);
  });

  afterAll(async () => {
    await cleanupRedis(app);
    await app.close();
  });

  afterEach(async () => {
    // Clear cache between tests
    await cleanupRedis(app);
  });

  describe('GET /api/repositories/score', () => {
    xit('should return scored repositories', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect((res) => {
          expect(res.body).toHaveProperty('data');
          expect(res.body).toHaveProperty('metadata');
          expect(Array.isArray(res.body.data)).toBe(true);
          expect(res.body.data.length).toBeGreaterThan(0);
        });
    });

    xit('should return repositories with score information', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect((res) => {
          const repo = res.body.data[0];
          expect(repo).toHaveProperty('name');
          expect(repo).toHaveProperty('fullName');
          expect(repo).toHaveProperty('stars');
          expect(repo).toHaveProperty('forks');
          expect(repo).toHaveProperty('score');
          expect(repo).toHaveProperty('scoreBreakdown');
          expect(repo.scoreBreakdown).toHaveProperty('starScore');
          expect(repo.scoreBreakdown).toHaveProperty('forkScore');
          expect(repo.scoreBreakdown).toHaveProperty('recencyScore');
        });
    });

    it('should sort repositories by score descending', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect((res) => {
          const scores = (res.body.data as []).map((repo: any) => repo.score);
          const sortedScores = [...scores].sort((a, b) => b - a);
          expect(scores).toEqual(sortedScores);
        });
    });

    it('should include metadata with query information', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', limit: 10 })
        .expect(200)
        .expect((res) => {
          expect(res.body.metadata).toHaveProperty('total');
          expect(res.body.metadata).toHaveProperty('limit');
          expect(res.body.metadata).toHaveProperty('cached');
          expect(res.body.metadata).toHaveProperty('queryTimeMs');
          expect(res.body.metadata).toHaveProperty('normalization');
          expect(res.body.metadata.limit).toBe(10);
          expect(typeof res.body.metadata.queryTimeMs).toBe('number');
        });
    });

    it('should include normalization information', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect((res) => {
          expect(res.body.metadata.normalization).toHaveProperty('method');
          expect(res.body.metadata.normalization).toHaveProperty('maxStars');
          expect(res.body.metadata.normalization).toHaveProperty('maxForks');
          expect(typeof res.body.metadata.normalization.maxStars).toBe(
            'number',
          );
          expect(typeof res.body.metadata.normalization.maxForks).toBe(
            'number',
          );
        });
    });

    it('should accept limit parameter', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', limit: 5 })
        .expect(200)
        .expect((res) => {
          expect(res.body.metadata.limit).toBe(5);
        });
    });

    it('should return same data from cache', async () => {
      const res1 = await request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200);

      const res2 = await request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200);

      expect(res1.body.data).toEqual(res2.body.data);
    });
  });

  describe('GET /api/repositories/score - validation', () => {
    it('should require createdAfter parameter', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .expect(400)
        .expect((res) => {
          expect(res.body).toHaveProperty('message');
        });
    });

    it('should validate createdAfter date format', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: 'invalid-date' })
        .expect(400);
    });

    it('should validate limit range (min)', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', limit: 0 })
        .expect(400);
    });

    it('should validate limit range (max)', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', limit: 101 })
        .expect(400);
    });

    it('should validate sort parameter values', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01', sort: 'invalid' })
        .expect(400);
    });

    it('should accept valid sort values', async () => {
      const validSorts = ['stars', 'forks', 'updated'];

      for (const sort of validSorts) {
        await request(app.getHttpServer())
          .get('/api/repositories/score')
          .query({ createdAfter: '2024-01-01', sort })
          .expect(200);
      }
    });
  });

  describe('DELETE /api/repositories/cache', () => {
    it('should return 204 No Content', () => {
      return request(app.getHttpServer())
        .delete('/api/repositories/cache')
        .expect(204)
        .expect((res) => {
          expect(res.body).toEqual({});
        });
    });

    it('should handle clearing empty cache', () => {
      return request(app.getHttpServer())
        .delete('/api/repositories/cache')
        .expect(204);
    });
  });

  describe('Response headers', () => {
    it('should include X-Request-Id header', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBeDefined();
          expect(typeof res.headers['x-request-id']).toBe('string');
        });
    });

    it('should return JSON content type', () => {
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200)
        .expect('Content-Type', /json/);
    });

    it('should preserve custom X-Request-Id if provided', () => {
      const customId = 'custom-test-id-12345';
      return request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .set('X-Request-Id', customId)
        .expect(200)
        .expect((res) => {
          expect(res.headers['x-request-id']).toBe(customId);
        });
    });
  });

  describe('Performance', () => {
    it('should respond within reasonable time (uncached)', async () => {
      const startTime = Date.now();
      await request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200);
      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(2000); // Should respond in < 2s
    });

    it('should respond quickly from cache', async () => {
      // Populate cache
      await request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200);

      // Measure cached response time
      const startTime = Date.now();
      await request(app.getHttpServer())
        .get('/api/repositories/score')
        .query({ createdAfter: '2024-01-01' })
        .expect(200);
      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(200); // Cached should be < 200ms
    });
  });
});
