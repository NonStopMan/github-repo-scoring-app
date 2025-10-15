/* eslint-disable @typescript-eslint/no-unsafe-call */
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { HttpException, HttpStatus } from '@nestjs/common';
import { GitHubService } from './github.service';
import { RepositorySearchCriteria } from '../../modules/repositories/interfaces/repository.interface';
import axios from 'axios';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('GitHubService', () => {
  let service: GitHubService;
  let mockAxiosInstance: any;

  const mockConfigService = {
    get: jest.fn((key: string) => {
      const config = {
        'app.githubToken': 'test-token',
        'app.githubApiTimeout': 10000,
        'app.githubUrl': 'https://api.github.com',
      };
      return config[key];
    }),
  };

  beforeEach(async () => {
    mockAxiosInstance = {
      get: jest.fn(),
    };

    mockedAxios.create.mockReturnValue(mockAxiosInstance);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GitHubService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<GitHubService>(GitHubService);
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

  describe('searchRepositories', () => {
    const mockGitHubResponse = {
      data: {
        total_count: 2,
        items: [
          {
            name: 'test-repo-1',
            full_name: 'owner/test-repo-123',
            owner: { login: 'owner' },
            description: 'Test repository 123',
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
            full_name: 'owner/test-repo-2222',
            owner: { login: 'owner' },
            description: null,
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
        ],
      },
      headers: {
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4999',
        'x-ratelimit-reset': '1609459200',
      },
    };

    it('should search repositories successfully', async () => {
      mockAxiosInstance.get.mockResolvedValue(mockGitHubResponse);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
        language: 'typescript',
        limit: 30,
        sort: 'stars',
      };

      const result = await service.searchRepositories(criteria);

      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('test-repo-1');
      expect(result[0].stars).toBe(15000);
      expect(result[0].forks).toBe(3000);
      expect(result[0].language).toBe('TypeScript');
      expect(result[0].createdAt).toBeInstanceOf(Date);
      expect(result[0].updatedAt).toBeInstanceOf(Date);
      expect(result[1].description).toBeNull();
      expect(result[1].homepage).toBeNull();
    });

    it('should build correct search query', async () => {
      mockAxiosInstance.get.mockResolvedValue(mockGitHubResponse);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
        language: 'typescript',
        limit: 50,
        sort: 'forks',
      };

      await service.searchRepositories(criteria);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        '/search/repositories',
        {
          params: {
            q: 'created:>=2024-01-01 language:typescript',
            sort: 'forks',
            order: 'desc',
            per_page: 50,
          },
        },
      );
    });

    it('should handle search without language filter', async () => {
      mockAxiosInstance.get.mockResolvedValue(mockGitHubResponse);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-06-15'),
        limit: 30,
      };

      await service.searchRepositories(criteria);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        '/search/repositories',
        expect.objectContaining({
          params: expect.objectContaining({
            q: 'created:>=2024-06-15',
          }),
        }),
      );
    });

    it('should limit per_page to 100 max', async () => {
      mockAxiosInstance.get.mockResolvedValue(mockGitHubResponse);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
        limit: 150, // Exceeds GitHub limit
      };

      await service.searchRepositories(criteria);

      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        '/search/repositories',
        expect.objectContaining({
          params: expect.objectContaining({
            per_page: 100,
          }),
        }),
      );
    });

    it('should throw HttpException on 401 unauthorized', async () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 401,
          data: { message: 'Bad credentials' },
        },
        message: 'Request failed with status code 401',
      };

      mockAxiosInstance.get.mockRejectedValue(error);
      mockedAxios.isAxiosError = jest.fn().mockReturnValue(true);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
      };

      await expect(service.searchRepositories(criteria)).rejects.toThrow(
        HttpException,
      );
      await expect(service.searchRepositories(criteria)).rejects.toThrow(
        'GitHub API authentication failed',
      );
    });

    it('should throw HttpException on 403 rate limit', async () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 403,
          data: { message: 'API rate limit exceeded' },
        },
        message: 'Request failed with status code 403',
      };

      mockAxiosInstance.get.mockRejectedValue(error);
      mockedAxios.isAxiosError = jest.fn().mockReturnValue(true);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
      };

      await expect(service.searchRepositories(criteria)).rejects.toThrow(
        HttpException,
      );
      await expect(service.searchRepositories(criteria)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
    });

    it('should throw HttpException on 422 invalid query', async () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 422,
          data: { message: 'Validation Failed' },
        },
        message: 'Request failed with status code 422',
      };

      mockAxiosInstance.get.mockRejectedValue(error);
      mockedAxios.isAxiosError = jest.fn().mockReturnValue(true);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
      };

      await expect(service.searchRepositories(criteria)).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
      });
    });

    it('should throw HttpException on 503 service unavailable', async () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 503,
          data: { message: 'Service Unavailable' },
        },
        message: 'Request failed with status code 503',
      };

      mockAxiosInstance.get.mockRejectedValue(error);
      mockedAxios.isAxiosError = jest.fn().mockReturnValue(true);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
      };

      await expect(service.searchRepositories(criteria)).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
    });

    it('should throw generic HttpException on unknown error', async () => {
      const error = new Error('Network error');

      mockAxiosInstance.get.mockRejectedValue(error);
      mockedAxios.isAxiosError = jest.fn().mockReturnValue(false);

      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
      };

      await expect(service.searchRepositories(criteria)).rejects.toThrow(
        'Failed to fetch repositories from GitHub',
      );
    });
  });

  describe('getRateLimitStatus', () => {
    it('should return rate limit status', async () => {
      const mockResponse = {
        data: {
          resources: {
            core: {
              limit: 5000,
              remaining: 4999,
              reset: 1609459200,
            },
          },
        },
      };

      mockAxiosInstance.get.mockResolvedValue(mockResponse);

      const result = await service.getRateLimitStatus();

      expect(result.limit).toBe(5000);
      expect(result.remaining).toBe(4999);
      expect(result.reset).toBeInstanceOf(Date);
      expect(mockAxiosInstance.get).toHaveBeenCalledWith('/rate_limit');
    });

    it('should throw error on failure', async () => {
      mockAxiosInstance.get.mockRejectedValue(new Error('Network error'));

      await expect(service.getRateLimitStatus()).rejects.toThrow();
    });
  });
});
