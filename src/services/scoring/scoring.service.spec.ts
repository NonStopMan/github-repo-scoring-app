import { Test, TestingModule } from '@nestjs/testing';
import { ScoringService } from './scoring.service';
import { BaselineConfigService } from '../../config/baseline-config.service';
import { Repository } from '../../modules/repositories/interfaces/repository.interface';

describe('ScoringService', () => {
  let service: ScoringService;
  let baselineConfigService: BaselineConfigService;

  const mockBaselines = {
    maxStars: 100000,
    maxForks: 50000,
    fetchedAt: new Date(),
    source: 'github_api' as const,
  };

  const mockBaselineConfigService = {
    getBaselines: jest.fn().mockResolvedValue(mockBaselines),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScoringService,
        {
          provide: BaselineConfigService,
          useValue: mockBaselineConfigService,
        },
      ],
    }).compile();

    service = module.get<ScoringService>(ScoringService);
    baselineConfigService = module.get<BaselineConfigService>(
      BaselineConfigService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('scoreRepositories', () => {
    it('should score multiple repositories', async () => {
      const repositories: Repository[] = [
        {
          name: 'test-repo-1',
          fullName: 'owner/test-repo-1',
          owner: 'owner',
          description: 'Test repository 1',
          stars: 15000,
          forks: 3000,
          watchers: 500,
          openIssues: 100,
          language: 'TypeScript',
          createdAt: new Date('2024-01-01'),
          updatedAt: new Date('2024-10-01'),
          url: 'https://github.com/owner/test-repo-1',
          homepage: null,
          score: 0,
        },
        {
          name: 'test-repo-2',
          fullName: 'owner/test-repo-2',
          owner: 'owner',
          description: 'Test repository 2',
          stars: 5000,
          forks: 1000,
          watchers: 200,
          openIssues: 50,
          language: 'JavaScript',
          createdAt: new Date('2024-02-01'),
          updatedAt: new Date('2024-09-01'),
          url: 'https://github.com/owner/test-repo-2',
          homepage: null,
          score: 0,
        },
      ];

      const result = await service.scoreRepositories(repositories);

      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty('score');
      expect(result[0]).toHaveProperty('scoreBreakdown');
      expect(result[0].scoreBreakdown).toHaveProperty('starScore');
      expect(result[0].scoreBreakdown).toHaveProperty('forkScore');
      expect(result[0].scoreBreakdown).toHaveProperty('recencyScore');
      expect(result[0].score).toBeGreaterThan(0);
      expect(result[0].score).toBeLessThanOrEqual(1);
      expect(baselineConfigService.getBaselines).toHaveBeenCalledTimes(1);
    });

    it('should return empty array for empty input', async () => {
      const result = await service.scoreRepositories([]);

      expect(result).toEqual([]);
      expect(baselineConfigService.getBaselines).toHaveBeenCalledTimes(1);
    });

    it('should handle repositories with zero stars and forks', async () => {
      const repositories: Repository[] = [
        {
          name: 'new-repo',
          fullName: 'owner/new-repo',
          owner: 'owner',
          description: 'Brand new repository',
          stars: 0,
          forks: 0,
          watchers: 0,
          openIssues: 0,
          language: 'TypeScript',
          createdAt: new Date(),
          updatedAt: new Date(),
          url: 'https://github.com/owner/new-repo',
          homepage: null,
          score: 0,
        },
      ];

      const result = await service.scoreRepositories(repositories);

      expect(result).toHaveLength(1);
      expect(result[0].scoreBreakdown.starScore).toBe(0);
      expect(result[0].scoreBreakdown.forkScore).toBe(0);
      expect(result[0].scoreBreakdown.recencyScore).toBeCloseTo(1, 1);
    });

    it('should calculate higher scores for recently updated repositories', async () => {
      const recentRepo: Repository = {
        name: 'recent-repo',
        fullName: 'owner/recent-repo',
        owner: 'owner',
        description: 'Recently updated',
        stars: 1000,
        forks: 200,
        watchers: 100,
        openIssues: 10,
        language: 'TypeScript',
        createdAt: new Date('2024-01-01'),
        updatedAt: new Date(), // Today
        url: 'https://github.com/owner/recent-repo',
        homepage: null,
        score: 0,
      };

      const oldRepo: Repository = {
        ...recentRepo,
        name: 'old-repo',
        fullName: 'owner/old-repo',
        updatedAt: new Date('2023-01-01'), // 1+ years ago
      };

      const [recentResult, oldResult] = await service.scoreRepositories([
        recentRepo,
        oldRepo,
      ]);

      expect(recentResult.scoreBreakdown.recencyScore).toBeGreaterThan(
        oldResult.scoreBreakdown.recencyScore,
      );
    });
  });

  describe('getScoringInfo', () => {
    it('should return scoring configuration', () => {
      const info = service.getScoringInfo();

      expect(info).toHaveProperty('weights');
      expect(info.weights.stars).toBe(0.5);
      expect(info.weights.forks).toBe(0.3);
      expect(info.weights.recency).toBe(0.2);
      expect(info).toHaveProperty('recencyDecayRate');
      expect(info).toHaveProperty('halfLifeDays');
      expect(info.halfLifeDays).toBeCloseTo(231, 0);
    });
  });

  describe('scoring algorithm accuracy', () => {
    it('should calculate correct weighted score', async () => {
      const repo: Repository = {
        name: 'test-repo',
        fullName: 'owner/test-repo',
        owner: 'owner',
        description: 'Test repository',
        stars: 10000, // log10(10001) / log10(100001) = ~0.8
        forks: 5000, // log10(5001) / log10(50001) = ~0.797
        watchers: 500,
        openIssues: 50,
        language: 'TypeScript',
        createdAt: new Date('2024-01-01'),
        updatedAt: new Date(), // Today, recency ~1.0
        url: 'https://github.com/owner/test-repo',
        homepage: null,
        score: 0,
      };

      const [result] = await service.scoreRepositories([repo]);

      // Expected: (0.8 * 0.5) + (0.787 * 0.3) + (1.0 * 0.2) ≈ 0.836
      expect(result.score).toBeGreaterThan(0.8);
      expect(result.score).toBeLessThan(0.9);
      expect(result.scoreBreakdown.starScore).toBeCloseTo(0.8, 1);
      expect(result.scoreBreakdown.forkScore).toBeCloseTo(0.787, 1);
      expect(result.scoreBreakdown.recencyScore).toBeCloseTo(1, 1);
    });

    it('should cap scores at 1.0 for repositories exceeding baselines', async () => {
      const repo: Repository = {
        name: 'mega-repo',
        fullName: 'owner/mega-repo',
        owner: 'owner',
        description: 'Mega popular repository',
        stars: 200000, // Exceeds maxStars of 100000
        forks: 100000, // Exceeds maxForks of 50000
        watchers: 50000,
        openIssues: 1000,
        language: 'TypeScript',
        createdAt: new Date('2020-01-01'),
        updatedAt: new Date(),
        url: 'https://github.com/owner/mega-repo',
        homepage: null,
        score: 0,
      };

      const [result] = await service.scoreRepositories([repo]);

      expect(result.scoreBreakdown.starScore).toBeLessThanOrEqual(1);
      expect(result.scoreBreakdown.forkScore).toBeLessThanOrEqual(1);
      expect(result.score).toBeLessThanOrEqual(1);
    });

    it('should apply exponential decay to recency score', async () => {
      // Test recency at different time intervals
      const now = new Date();
      const testCases = [
        { daysAgo: 0, expectedScore: 1.0 },
        { daysAgo: 230, expectedScore: 0.5 }, // Half-life
        { daysAgo: 460, expectedScore: 0.25 }, // Double half-life
      ];

      for (const testCase of testCases) {
        const updatedAt = new Date(now);
        updatedAt.setDate(updatedAt.getDate() - testCase.daysAgo);

        const repo: Repository = {
          name: 'test-repo',
          fullName: 'owner/test-repo',
          owner: 'owner',
          description: 'Test repository',
          stars: 1000,
          forks: 200,
          watchers: 100,
          openIssues: 10,
          language: 'TypeScript',
          createdAt: new Date('2024-01-01'),
          updatedAt,
          url: 'https://github.com/owner/test-repo',
          homepage: null,
          score: 0,
        };

        const [result] = await service.scoreRepositories([repo]);

        expect(result.scoreBreakdown.recencyScore).toBeCloseTo(
          testCase.expectedScore,
          1,
        );
      }
    });
  });
});
