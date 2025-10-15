import { Test, TestingModule } from '@nestjs/testing';
import { RepositoriesController } from './repositories.controller';
import { RepositoriesService } from './repositories.service';
import { BaselineConfigService } from '../../config/baseline-config.service';
import { SearchRepositoriesDto } from './dto/search-repositories.dto';
import { ScoredRepository } from './interfaces/repository.interface';

describe('RepositoriesController', () => {
  let controller: RepositoriesController;
  let repositoriesService: RepositoriesService;
  let baselineConfigService: BaselineConfigService;

  const mockScoredRepositories: ScoredRepository[] = [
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
      score: 0.85,
      scoreBreakdown: {
        starScore: 0.82,
        forkScore: 0.75,
        recencyScore: 0.95,
      },
    },
  ];

  const mockBaselines = {
    maxStars: 100000,
    maxForks: 50000,
    fetchedAt: new Date(),
    source: 'github_api' as const,
  };

  const mockRepositoriesService = {
    searchAndScoreRepositories: jest.fn(),
    clearAllCaches: jest.fn(),
  };

  const mockBaselineConfigService = {
    getBaselines: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RepositoriesController],
      providers: [
        {
          provide: RepositoriesService,
          useValue: mockRepositoriesService,
        },
        {
          provide: BaselineConfigService,
          useValue: mockBaselineConfigService,
        },
      ],
    }).compile();

    controller = module.get<RepositoriesController>(RepositoriesController);
    repositoriesService = module.get<RepositoriesService>(RepositoriesService);
    baselineConfigService = module.get<BaselineConfigService>(
      BaselineConfigService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('searchAndScore', () => {
    const dto: SearchRepositoriesDto = {
      createdAfter: '2024-01-01',
      language: 'typescript',
      limit: 30,
      sort: 'stars',
    };

    it('should return search results with metadata', async () => {
      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: mockScoredRepositories,
        cached: false,
        queryTimeMs: 250,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(mockBaselines);

      const result = await controller.searchAndScore(dto);

      expect(result).toHaveProperty('data');
      expect(result).toHaveProperty('metadata');
      expect(result.data).toEqual(mockScoredRepositories);
      expect(result.metadata).toEqual({
        total: 1,
        limit: 30,
        cached: false,
        queryTimeMs: 250,
        normalization: {
          method: 'github_api',
          maxStars: 100000,
          maxForks: 50000,
        },
      });
      expect(
        repositoriesService.searchAndScoreRepositories,
      ).toHaveBeenCalledWith(dto);
      expect(baselineConfigService.getBaselines).toHaveBeenCalled();
    });

    it('should handle cached results', async () => {
      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: mockScoredRepositories,
        cached: true,
        queryTimeMs: 15,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(mockBaselines);

      const result = await controller.searchAndScore(dto);

      expect(result.metadata.cached).toBe(true);
      expect(result.metadata.queryTimeMs).toBe(15);
    });

    it('should handle empty results', async () => {
      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: [],
        cached: false,
        queryTimeMs: 200,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(mockBaselines);

      const result = await controller.searchAndScore(dto);

      expect(result.data).toEqual([]);
      expect(result.metadata.total).toBe(0);
    });

    it('should use default limit when not provided', async () => {
      const dtoWithoutLimit: SearchRepositoriesDto = {
        createdAfter: '2024-01-01',
      };

      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: mockScoredRepositories,
        cached: false,
        queryTimeMs: 250,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(mockBaselines);

      const result = await controller.searchAndScore(dtoWithoutLimit);

      expect(result.metadata.limit).toBe(30);
    });

    it('should include baseline source in metadata', async () => {
      const cachedBaselines = {
        ...mockBaselines,
        source: 'cache' as const,
      };

      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: mockScoredRepositories,
        cached: false,
        queryTimeMs: 250,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(cachedBaselines);

      const result = await controller.searchAndScore(dto);

      expect(result.metadata.normalization.method).toBe('cache');
    });

    it('should handle different sort options', async () => {
      const dtoWithForkSort: SearchRepositoriesDto = {
        createdAfter: '2024-01-01',
        sort: 'forks',
      };

      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: mockScoredRepositories,
        cached: false,
        queryTimeMs: 250,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(mockBaselines);

      await controller.searchAndScore(dtoWithForkSort);

      expect(
        repositoriesService.searchAndScoreRepositories,
      ).toHaveBeenCalledWith(dtoWithForkSort);
    });

    it('should handle multiple repositories in response', async () => {
      const multipleRepos: ScoredRepository[] = [
        mockScoredRepositories[0],
        {
          ...mockScoredRepositories[0],
          name: 'test-repo-2',
          fullName: 'owner/test-repo-2',
          score: 0.75,
        },
        {
          ...mockScoredRepositories[0],
          name: 'test-repo-3',
          fullName: 'owner/test-repo-3',
          score: 0.65,
        },
      ];

      mockRepositoriesService.searchAndScoreRepositories.mockResolvedValue({
        repositories: multipleRepos,
        cached: false,
        queryTimeMs: 350,
      });
      mockBaselineConfigService.getBaselines.mockResolvedValue(mockBaselines);

      const result = await controller.searchAndScore(dto);

      expect(result.data).toHaveLength(3);
      expect(result.metadata.total).toBe(3);
    });
  });

  describe('clearCache', () => {
    it('should call clearAllCaches', async () => {
      mockRepositoriesService.clearAllCaches.mockResolvedValue(undefined);

      await controller.clearCache();

      expect(repositoriesService.clearAllCaches).toHaveBeenCalled();
    });

    it('should return void', async () => {
      mockRepositoriesService.clearAllCaches.mockResolvedValue(undefined);

      const result = await controller.clearCache();

      expect(result).toBeUndefined();
    });
  });
});
