import { Test, TestingModule } from '@nestjs/testing';
import { RepositoriesService } from './repositories.service';
import { GitHubService } from '../../services/github/github.service';
import { ScoringService } from '../../services/scoring/scoring.service';
import { CacheService } from '../../services/cache/cache.service';
import { SearchRepositoriesDto } from './dto/search-repositories.dto';
import {
  Repository,
  ScoredRepository,
} from './interfaces/repository.interface';

describe('RepositoriesService', () => {
  let service: RepositoriesService;
  let githubService: GitHubService;
  let scoringService: ScoringService;
  let cacheService: CacheService;

  const mockRepositories: Repository[] = [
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

  const mockScoredRepositories: ScoredRepository[] = [
    {
      ...mockRepositories[0],
      score: 0.85,
      scoreBreakdown: {
        starScore: 0.82,
        forkScore: 0.75,
        recencyScore: 0.95,
      },
    },
    {
      ...mockRepositories[1],
      score: 0.72,
      scoreBreakdown: {
        starScore: 0.68,
        forkScore: 0.62,
        recencyScore: 0.88,
      },
    },
  ];

  const mockGitHubService = {
    searchRepositories: jest.fn(),
  };

  const mockScoringService = {
    scoreRepositories: jest.fn(),
  };

  const mockCacheService = {
    buildCacheKey: jest.fn(),
    get: jest.fn(),
    set: jest.fn(),
    delete: jest.fn(),
    clearAll: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RepositoriesService,
        {
          provide: GitHubService,
          useValue: mockGitHubService,
        },
        {
          provide: ScoringService,
          useValue: mockScoringService,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
      ],
    }).compile();

    service = module.get<RepositoriesService>(RepositoriesService);
    githubService = module.get<GitHubService>(GitHubService);
    scoringService = module.get<ScoringService>(ScoringService);
    cacheService = module.get<CacheService>(CacheService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('searchAndScoreRepositories', () => {
    const dto: SearchRepositoriesDto = {
      createdAfter: '2024-01-01',
      language: 'typescript',
      limit: 30,
      sort: 'stars',
    };

    it('should return cached results if available', async () => {
      const cacheKey = 'repositories:2024-01-01:typescript:30:stars';
      mockCacheService.buildCacheKey.mockReturnValue(cacheKey);
      mockCacheService.get.mockResolvedValue(mockScoredRepositories);

      const result = await service.searchAndScoreRepositories(dto);

      expect(result.repositories).toEqual(mockScoredRepositories);
      expect(result.cached).toBe(true);
      expect(result.queryTimeMs).toBeGreaterThanOrEqual(0);
      expect(cacheService.buildCacheKey).toHaveBeenCalled();
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(githubService.searchRepositories).not.toHaveBeenCalled();
      expect(scoringService.scoreRepositories).not.toHaveBeenCalled();
    });

    it('should fetch, score, and cache results on cache miss', async () => {
      const cacheKey = 'repositories:2024-01-01:typescript:30:stars';
      mockCacheService.buildCacheKey.mockReturnValue(cacheKey);
      mockCacheService.get.mockResolvedValue(null);
      mockGitHubService.searchRepositories.mockResolvedValue(mockRepositories);
      mockScoringService.scoreRepositories.mockResolvedValue(
        mockScoredRepositories,
      );

      const result = await service.searchAndScoreRepositories(dto);

      expect(result.repositories).toEqual(mockScoredRepositories);
      expect(result.cached).toBe(false);
      expect(result.queryTimeMs).toBeGreaterThanOrEqual(0);
      expect(cacheService.get).toHaveBeenCalledWith(cacheKey);
      expect(githubService.searchRepositories).toHaveBeenCalledWith({
        createdAfter: new Date('2024-01-01'),
        language: 'typescript',
        limit: 30,
        sort: 'stars',
      });
      expect(scoringService.scoreRepositories).toHaveBeenCalledWith(
        mockRepositories,
      );
      expect(cacheService.set).toHaveBeenCalledWith(
        cacheKey,
        mockScoredRepositories,
      );
    });

    it('should sort repositories by score descending', async () => {
      const unsortedScored = [
        { ...mockScoredRepositories[1] }, // Lower score (0.72)
        { ...mockScoredRepositories[0] }, // Higher score (0.85)
      ];

      mockCacheService.buildCacheKey.mockReturnValue('cache-key');
      mockCacheService.get.mockResolvedValue(null);
      mockGitHubService.searchRepositories.mockResolvedValue(mockRepositories);
      mockScoringService.scoreRepositories.mockResolvedValue(unsortedScored);

      const result = await service.searchAndScoreRepositories(dto);

      expect(result.repositories[0].score).toBeGreaterThan(
        result.repositories[1].score,
      );
      expect(result.repositories[0].score).toBe(0.85);
      expect(result.repositories[1].score).toBe(0.72);
    });

    it('should handle empty results', async () => {
      mockCacheService.buildCacheKey.mockReturnValue('cache-key');
      mockCacheService.get.mockResolvedValue(null);
      mockGitHubService.searchRepositories.mockResolvedValue([]);
      mockScoringService.scoreRepositories.mockResolvedValue([]);

      const result = await service.searchAndScoreRepositories(dto);

      expect(result.repositories).toEqual([]);
      expect(result.cached).toBe(false);
      expect(githubService.searchRepositories).toHaveBeenCalled();
      expect(scoringService.scoreRepositories).toHaveBeenCalledWith([]);
    });

    it('should convert createdAfter string to Date object', async () => {
      mockCacheService.buildCacheKey.mockReturnValue('cache-key');
      mockCacheService.get.mockResolvedValue(null);
      mockGitHubService.searchRepositories.mockResolvedValue([]);
      mockScoringService.scoreRepositories.mockResolvedValue([]);

      await service.searchAndScoreRepositories(dto);

      expect(githubService.searchRepositories).toHaveBeenCalledWith(
        expect.objectContaining({
          createdAfter: expect.any(Date),
        }),
      );
    });

    it('should handle optional parameters', async () => {
      const minimalDto: SearchRepositoriesDto = {
        createdAfter: '2024-01-01',
      };

      mockCacheService.buildCacheKey.mockReturnValue('cache-key');
      mockCacheService.get.mockResolvedValue(null);
      mockGitHubService.searchRepositories.mockResolvedValue([]);
      mockScoringService.scoreRepositories.mockResolvedValue([]);

      await service.searchAndScoreRepositories(minimalDto);

      expect(githubService.searchRepositories).toHaveBeenCalledWith({
        createdAfter: expect.any(Date),
        language: undefined,
        limit: undefined,
        sort: undefined,
      });
    });
  });

  describe('clearCache', () => {
    it('should clear cache for specific criteria', async () => {
      const criteria = {
        createdAfter: new Date('2024-01-01'),
        language: 'typescript',
        limit: 30,
        sort: 'stars' as const,
      };

      const cacheKey = 'repositories:2024-01-01:typescript:30:stars';
      mockCacheService.buildCacheKey.mockReturnValue(cacheKey);

      await service.clearCache(criteria);

      expect(cacheService.buildCacheKey).toHaveBeenCalledWith(criteria);
      expect(cacheService.delete).toHaveBeenCalledWith(cacheKey);
    });
  });

  describe('clearAllCaches', () => {
    it('should clear all repository caches', async () => {
      await service.clearAllCaches();

      expect(cacheService.clearAll).toHaveBeenCalledWith('repositories:*');
    });
  });
});
