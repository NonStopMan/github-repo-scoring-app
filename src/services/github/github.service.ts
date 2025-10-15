import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance, AxiosError } from 'axios';
import {
  Repository,
  RepositorySearchCriteria,
} from '../../modules/repositories/interfaces/repository.interface';
import { GitHubRepository, GitHubSearchResponse } from './github.interface';

@Injectable()
export class GitHubService {
  private readonly logger = new Logger(GitHubService.name);
  private readonly githubClient: AxiosInstance;

  constructor(private readonly configService: ConfigService) {
    const githubToken = this.configService.get<string>('app.githubToken');
    const apiTimeout = this.configService.get<number>('app.githubApiTimeout');
    const apiUrl = this.configService.get<string>('app.githubUrl');
    this.logger.log(`GitHub API URL: ${apiUrl}`);

    this.githubClient = axios.create({
      baseURL: apiUrl,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(githubToken && { Authorization: `Bearer ${githubToken}` }),
      },
      timeout: apiTimeout,
    });

    this.logger.log(
      `GitHub client initialized ${githubToken ? 'with' : 'without'} authentication`,
    );
  }

  /**
   * Search repositories based on criteria
   */
  async searchRepositories(
    criteria: RepositorySearchCriteria,
  ): Promise<Repository[]> {
    try {
      const query = this.buildSearchQuery(criteria);

      this.logger.debug(`Searching GitHub with query: ${query}`);

      const response = await this.githubClient.get<GitHubSearchResponse>(
        '/search/repositories',
        {
          params: {
            q: query,
            sort: criteria.sort || 'stars',
            order: 'desc',
            per_page: Math.min(criteria.limit || 30, 100),
          },
        },
      );

      this.logger.log(
        `Found ${response.data.items.length} repositories (total: ${response.data.total_count})`,
      );

      // Log rate limit info
      this.logRateLimitInfo(response.headers);

      return response.data.items.map((item) => this.transformRepository(item));
    } catch (error) {
      this.logger.error('Error searching repositories', error);
      this.handleGitHubError(error);
    }
  }

  /**
   * Build GitHub search query string
   */
  private buildSearchQuery(criteria: RepositorySearchCriteria): string {
    const parts: string[] = [];

    // Created date filter
    const dateStr = criteria.createdAfter.toISOString().split('T')[0];
    parts.push(`created:>=${dateStr}`);

    // Language filter
    if (criteria.language) {
      parts.push(`language:${criteria.language}`);
    }

    return parts.join(' ');
  }

  /**
   * Transform GitHub API response to internal Repository model
   */
  private transformRepository(ghRepo: GitHubRepository): Repository {
    return {
      name: ghRepo.name,
      fullName: ghRepo.full_name,
      owner: ghRepo.owner.login,
      description: ghRepo.description,
      stars: ghRepo.stargazers_count,
      forks: ghRepo.forks_count,
      watchers: ghRepo.watchers_count,
      openIssues: ghRepo.open_issues_count,
      language: ghRepo.language,
      createdAt: new Date(ghRepo.created_at),
      updatedAt: new Date(ghRepo.updated_at),
      url: ghRepo.html_url,
      homepage: ghRepo.homepage,
      score: 0, // Will be calculated by scoring service
    };
  }

  /**
   * Log GitHub API rate limit information
   */
  private logRateLimitInfo(headers: any): void {
    const limit = headers['x-ratelimit-limit'];
    const remaining = headers['x-ratelimit-remaining'];
    const reset = headers['x-ratelimit-reset'];

    if (limit && remaining) {
      this.logger.debug(
        `GitHub API rate limit: ${remaining}/${limit} remaining`,
      );

      if (parseInt(remaining) < 10) {
        const resetDate = new Date(parseInt(reset) * 1000);
        this.logger.warn(
          `Low rate limit! Only ${remaining} requests remaining. Resets at ${resetDate.toISOString()}`,
        );
      }
    }
  }

  /**
   * Handle GitHub API errors
   */
  private handleGitHubError(error: any): never {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError<any>;
      const status = axiosError.response?.status;
      const message = (axiosError.response?.data?.message ||
        axiosError.message) as string;

      this.logger.error(`GitHub API error (${status}): ${message}`);

      switch (status) {
        case 401:
          throw new HttpException(
            'GitHub API authentication failed. Check your token.',
            HttpStatus.UNAUTHORIZED,
          );

        case 403:
          if (message?.includes('rate limit')) {
            throw new HttpException(
              'GitHub API rate limit exceeded. Please try again later or add a GitHub token.',
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }
          throw new HttpException(
            'GitHub API access forbidden',
            HttpStatus.FORBIDDEN,
          );

        case 422:
          throw new HttpException(
            'Invalid search query parameters',
            HttpStatus.BAD_REQUEST,
          );

        case 503:
          throw new HttpException(
            'GitHub API is temporarily unavailable',
            HttpStatus.SERVICE_UNAVAILABLE,
          );

        default:
          throw new HttpException(
            `GitHub API error: ${message}`,
            HttpStatus.INTERNAL_SERVER_ERROR,
          );
      }
    }

    this.logger.error('Unexpected error:', error);
    throw new HttpException(
      'Failed to fetch repositories from GitHub',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  /**
   * Get current rate limit status
   */
  async getRateLimitStatus(): Promise<{
    limit: number;
    remaining: number;
    reset: Date;
  }> {
    try {
      const response = await this.githubClient.get('/rate_limit');
      const core = response.data.resources.core;

      return {
        limit: core.limit,
        remaining: core.remaining,
        reset: new Date(core.reset * 1000),
      };
    } catch (error) {
      this.logger.error('Failed to fetch rate limit status', error);
      throw error;
    }
  }
}
