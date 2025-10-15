import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { InjectRedis } from '@songkeys/nestjs-redis';
import Redis from 'ioredis';

export interface NormalizationBaselines {
  maxStars: number;
  maxForks: number;
  fetchedAt: Date;
  source: 'github_api' | 'cache' | 'fallback';
}

interface GitHubRepository {
  stargazers_count: number;
  forks_count: number;
}

interface GitHubSearchResponse {
  items: GitHubRepository[];
}

@Injectable()
export class BaselineConfigService implements OnModuleInit {
  private readonly logger = new Logger(BaselineConfigService.name);
  private readonly githubClient: AxiosInstance;
  private readonly CACHE_KEY = 'normalization:baselines';
  private readonly cacheTtl: number;

  // Fallback values if API fails
  private readonly FALLBACK_BASELINES: NormalizationBaselines = {
    maxStars: 50000,
    maxForks: 10000,
    fetchedAt: new Date(),
    source: 'fallback',
  };

  constructor(
    private readonly configService: ConfigService,
    @InjectRedis() private readonly redis: Redis,
  ) {
    const githubApiUrl = this.configService.get<string>('app.githubUrl');
    const githubToken = this.configService.get<string>('app.githubToken');
    const apiTimeout = this.configService.get<number>('app.githubApiTimeout');
    this.cacheTtl = this.configService.get<number>(
      'app.baselineCacheTtl',
      86400,
    );

    this.githubClient = axios.create({
      baseURL: githubApiUrl,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(githubToken && { Authorization: `Bearer ${githubToken}` }),
      },
      timeout: apiTimeout,
    });
  }

  /**
   * Initialize baselines on module startup
   */
  async onModuleInit(): Promise<void> {
    this.logger.log('Initializing normalization baselines...');

    try {
      await this.getBaselines();
      this.logger.log('✓ Baselines initialized successfully');
    } catch (error) {
      this.logger.error('Failed to initialize baselines on startup', error);
    }
  }

  /**
   * Get normalization baselines (from cache or fetch new)
   */
  async getBaselines(): Promise<NormalizationBaselines> {
    // Try to get from cache first
    const cached = await this.getBaselinesFromCache();
    if (cached) {
      this.logger.debug('Using cached baselines');
      return cached;
    }

    // Cache miss - fetch from GitHub
    this.logger.log('Cache miss - fetching baselines from GitHub API');

    try {
      const baselines = await this.fetchBaselinesFromGitHub();
      await this.cacheBaselines(baselines);
      return baselines;
    } catch (error) {
      this.logger.error('Failed to fetch baselines from GitHub', error);

      // Return fallback values
      this.logger.warn('Using fallback baseline values');
      return this.FALLBACK_BASELINES;
    }
  }

  /**
   * Fetch baselines from GitHub API
   */
  private async fetchBaselinesFromGitHub(): Promise<NormalizationBaselines> {
    this.logger.log('Fetching top repositories from GitHub...');

    // Fetch top 10 most starred repositories
    const topStarredRepos = await this.fetchTopRepositories('stars');

    // Fetch top 10 most forked repositories
    const topForkedRepos = await this.fetchTopRepositories('forks');

    // Use the 10th repo (last one) as baseline to avoid extreme outliers
    const maxStars =
      topStarredRepos[9]?.stargazers_count || this.FALLBACK_BASELINES.maxStars;
    const maxForks =
      topForkedRepos[9]?.forks_count || this.FALLBACK_BASELINES.maxForks;

    const baselines: NormalizationBaselines = {
      maxStars,
      maxForks,
      fetchedAt: new Date(),
      source: 'github_api',
    };

    this.logger.log(
      `✓ Fetched baselines: maxStars=${maxStars}, maxForks=${maxForks}`,
    );

    return baselines;
  }

  /**
   * Fetch top repositories sorted by a specific metric
   */
  private async fetchTopRepositories(
    sortBy: 'stars' | 'forks',
  ): Promise<GitHubRepository[]> {
    try {
      const response = await this.githubClient.get<GitHubSearchResponse>(
        '/search/repositories',
        {
          params: {
            q: `${sortBy}:>1`,
            sort: sortBy,
            order: 'desc',
            per_page: 10,
          },
        },
      );

      return response.data.items;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const message = error.response?.data?.message || error.message;

        this.logger.error(`GitHub API error (${status}): ${message}`);

        // Handle rate limiting
        if (status === 403 || status === 429) {
          this.logger.warn('Rate limit hit - consider using GitHub token');
        }
      }
      throw error;
    }
  }

  /**
   * Get baselines from Redis cache
   */
  private async getBaselinesFromCache(): Promise<NormalizationBaselines | null> {
    try {
      const cached = await this.redis.get(this.CACHE_KEY);

      if (!cached) {
        return null;
      }

      const baselines = JSON.parse(cached) as NormalizationBaselines;

      // Convert fetchedAt string back to Date
      baselines.fetchedAt = new Date(baselines.fetchedAt);
      baselines.source = 'cache';

      return baselines;
    } catch (error) {
      this.logger.error('Failed to read from cache', error);
      return null;
    }
  }

  /**
   * Cache baselines in Redis
   */
  private async cacheBaselines(
    baselines: NormalizationBaselines,
  ): Promise<void> {
    try {
      await this.redis.setex(
        this.CACHE_KEY,
        this.cacheTtl,
        JSON.stringify(baselines),
      );

      this.logger.debug('Baselines cached successfully');
    } catch (error) {
      this.logger.error('Failed to cache baselines', error);
    }
  }

  /**
   * Force refresh baselines (bypass cache)
   */
  async refreshBaselines(): Promise<NormalizationBaselines> {
    this.logger.log('Force refreshing baselines...');

    try {
      const baselines = await this.fetchBaselinesFromGitHub();
      await this.cacheBaselines(baselines);
      return baselines;
    } catch (error) {
      this.logger.error('Failed to refresh baselines', error);
      return this.FALLBACK_BASELINES;
    }
  }

  /**
   * Get current cache TTL info
   */
  async getCacheInfo(): Promise<{ ttl: number; exists: boolean }> {
    const ttl = await this.redis.ttl(this.CACHE_KEY);
    return {
      ttl: ttl > 0 ? ttl : 0,
      exists: ttl > 0,
    };
  }

  /**
   * Clear cached baselines
   */
  async clearCache(): Promise<void> {
    await this.redis.del(this.CACHE_KEY);
    this.logger.log('Baseline cache cleared');
  }
}
