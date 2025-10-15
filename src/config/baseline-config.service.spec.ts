/* eslint-disable @typescript-eslint/no-unsafe-call */
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BaselineConfigService } from './baseline-config.service';
import axios from 'axios';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('BaselineConfigService', () => {
  let service: BaselineConfigService;
  let mockRedis: any;
  let mockAxiosInstance: any;

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: any) => {
      const config = {
        'app.githubUrl': 'https://api.github.com',
        'app.githubToken': 'test-token',
        'app.githubApiTimeout': 10000,
        'app.baselineCacheTtl': 86400,
      };
      return config[key] || defaultValue;
    }),
  };

  beforeEach(async () => {
    mockRedis = {
      get: jest.fn(),
      setex: jest.fn(),
      del: jest.fn(),
      ttl: jest.fn(),
    };

    mockAxiosInstance = {
      get: jest.fn(),
    };

    mockedAxios.create.mockReturnValue(mockAxiosInstance);
    mockedAxios.isAxiosError = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BaselineConfigService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: 'RedisModule:default',
          useValue: mockRedis,
        },
      ],
    }).compile();

    service = module.get<BaselineConfigService>(BaselineConfigService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('initialization', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should create axios instance with correct configuration', () => {
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: 'https://api.github.com',
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          Authorization: 'Bearer test-token',
        },
        timeout: 10000,
      });
    });
  });

  describe('getBaselines', () => {
    it('should return cached baselines if available', async () => {
      const cachedBaselines = {
        maxStars: 100000,
        maxForks: 50000,
        fetchedAt: '2024-10-01T00:00:00.000Z',
        source: 'github_api',
      };

      mockRedis.get.mockResolvedValue(JSON.stringify(cachedBaselines));

      const result = await service.getBaselines();

      expect(result.maxStars).toBe(100000);
      expect(result.maxForks).toBe(50000);
      expect(result.fetchedAt).toBeInstanceOf(Date);
      expect(result.source).toBe('cache');
      expect(mockRedis.get).toHaveBeenCalledWith('normalization:baselines');
      expect(mockAxiosInstance.get).not.toHaveBeenCalled();
    });

    it('should fetch from GitHub API on cache miss', async () => {
      mockRedis.get.mockResolvedValue(null);

      const mockStarredRepos = {
        data: {
          items: Array(10)
            .fill(null)
            .map((_, i) => ({
              stargazers_count: 100000 - i * 1000,
              forks_count: 50000 - i * 500,
            })),
        },
      };

      const mockForkedRepos = {
        data: {
          items: Array(10)
            .fill(null)
            .map((_, i) => ({
              stargazers_count: 80000 - i * 1000,
              forks_count: 60000 - i * 500,
            })),
        },
      };

      mockAxiosInstance.get
        .mockResolvedValueOnce(mockStarredRepos) // stars query
        .mockResolvedValueOnce(mockForkedRepos); // forks query

      const result = await service.getBaselines();

      expect(result.maxStars).toBe(91000); // 10th repo from starred
      expect(result.maxForks).toBe(55500); // 10th repo from forked
      expect(result.source).toBe('github_api');
      expect(result.fetchedAt).toBeInstanceOf(Date);
      expect(mockAxiosInstance.get).toHaveBeenCalledTimes(2);
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should return fallback values on API error', async () => {
      mockRedis.get.mockResolvedValue(null);
      mockAxiosInstance.get.mockRejectedValue(new Error('API error'));
      mockedAxios.isAxiosError.mockReturnValue(false);

      const result = await service.getBaselines();

      expect(result.maxStars).toBe(50000);
      expect(result.maxForks).toBe(10000);
      expect(result.source).toBe('fallback');
    });

    it('should handle rate limit errors', async () => {
      mockRedis.get.mockResolvedValue(null);

      const rateLimitError = {
        isAxiosError: true,
        response: {
          status: 403,
          data: { message: 'API rate limit exceeded' },
        },
        message: 'Request failed',
      };

      mockAxiosInstance.get.mockRejectedValue(rateLimitError);
      mockedAxios.isAxiosError.mockReturnValue(true);

      const result = await service.getBaselines();

      expect(result.source).toBe('fallback');
    });

    it('should cache fetched baselines', async () => {
      mockRedis.get.mockResolvedValue(null);

      const mockRepos = {
        data: {
          items: Array(10)
            .fill(null)
            .map((_, i) => ({
              stargazers_count: 100000 - i * 1000,
              forks_count: 50000 - i * 500,
            })),
        },
      };

      mockAxiosInstance.get.mockResolvedValue(mockRepos);

      await service.getBaselines();

      expect(mockRedis.setex).toHaveBeenCalledWith(
        'normalization:baselines',
        86400,
        expect.stringContaining('maxStars'),
      );
    });
  });

  describe('refreshBaselines', () => {
    it('should fetch fresh baselines from GitHub API', async () => {
      const mockRepos = {
        data: {
          items: Array(10)
            .fill(null)
            .map((_, i) => ({
              stargazers_count: 120000 - i * 1000,
              forks_count: 60000 - i * 500,
            })),
        },
      };

      mockAxiosInstance.get.mockResolvedValue(mockRepos);

      const result = await service.refreshBaselines();

      expect(result.maxStars).toBe(111000);
      expect(result.maxForks).toBe(55500);
      expect(result.source).toBe('github_api');
      expect(mockRedis.setex).toHaveBeenCalled();
    });

    it('should return fallback values on error', async () => {
      mockAxiosInstance.get.mockRejectedValue(new Error('API error'));
      mockedAxios.isAxiosError.mockReturnValue(false);

      const result = await service.refreshBaselines();

      expect(result.source).toBe('fallback');
    });
  });

  describe('getCacheInfo', () => {
    it('should return cache TTL info when cache exists', async () => {
      mockRedis.ttl.mockResolvedValue(3600);

      const result = await service.getCacheInfo();

      expect(result.ttl).toBe(3600);
      expect(result.exists).toBe(true);
    });

    it('should return info when cache does not exist', async () => {
      mockRedis.ttl.mockResolvedValue(-2);

      const result = await service.getCacheInfo();

      expect(result.ttl).toBe(0);
      expect(result.exists).toBe(false);
    });

    it('should handle negative TTL values', async () => {
      mockRedis.ttl.mockResolvedValue(-1);

      const result = await service.getCacheInfo();

      expect(result.ttl).toBe(0);
      expect(result.exists).toBe(false);
    });
  });

  describe('clearCache', () => {
    it('should delete cached baselines', async () => {
      mockRedis.del.mockResolvedValue(1);

      await service.clearCache();

      expect(mockRedis.del).toHaveBeenCalledWith('normalization:baselines');
    });
  });

  describe('API query construction', () => {
    it('should query top starred repositories correctly', async () => {
      mockRedis.get.mockResolvedValue(null);

      const mockRepos = {
        data: {
          items: Array(10)
            .fill(null)
            .map(() => ({ stargazers_count: 100000, forks_count: 50000 })),
        },
      };

      mockAxiosInstance.get.mockResolvedValue(mockRepos);

      await service.getBaselines();

      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        '/search/repositories',
        {
          params: {
            q: 'stars:>1',
            sort: 'stars',
            order: 'desc',
            per_page: 10,
          },
        },
      );
    });

    it('should query top forked repositories correctly', async () => {
      mockRedis.get.mockResolvedValue(null);

      const mockRepos = {
        data: {
          items: Array(10)
            .fill(null)
            .map(() => ({ stargazers_count: 100000, forks_count: 50000 })),
        },
      };

      mockAxiosInstance.get.mockResolvedValue(mockRepos);

      await service.getBaselines();

      expect(mockAxiosInstance.get).toHaveBeenNthCalledWith(
        2,
        '/search/repositories',
        {
          params: {
            q: 'forks:>1',
            sort: 'forks',
            order: 'desc',
            per_page: 10,
          },
        },
      );
    });
  });

  describe('onModuleInit', () => {
    it('should initialize baselines on module startup', async () => {
      const cachedBaselines = {
        maxStars: 100000,
        maxForks: 50000,
        fetchedAt: '2024-10-01T00:00:00.000Z',
        source: 'github_api',
      };

      mockRedis.get.mockResolvedValue(JSON.stringify(cachedBaselines));

      await service.onModuleInit();

      expect(mockRedis.get).toHaveBeenCalled();
    });

    it('should handle initialization errors gracefully', async () => {
      mockRedis.get.mockRejectedValue(new Error('Redis error'));

      await expect(service.onModuleInit()).resolves.not.toThrow();
    });
  });
});
