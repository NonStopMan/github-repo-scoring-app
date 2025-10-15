import { Injectable, Logger } from '@nestjs/common';
import { SearchRepositoriesDto } from './dto/search-repositories.dto';
import {
  RepositorySearchCriteria,
  ScoredRepository,
} from './interfaces/repository.interface';
import { GitHubService } from '../../services/github/github.service';
import { CacheService } from '../../services/cache/cache.service';
import { ScoringService } from '../../services/scoring/scoring.service';
@Injectable()
export class RepositoriesService {
  private readonly logger = new Logger(RepositoriesService.name);

  constructor(
    private readonly githubService: GitHubService,
    private readonly scoringService: ScoringService,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Search and score repositories
   */
  async searchAndScoreRepositories(dto: SearchRepositoriesDto): Promise<{
    repositories: ScoredRepository[];
    cached: boolean;
    queryTimeMs: number;
  }> {
    const startTime = Date.now();

    // Build search criteria
    const criteria: RepositorySearchCriteria = {
      createdAfter: new Date(dto.createdAfter),
      language: dto.language,
      limit: dto.limit,
      sort: dto.sort,
    };

    // Check cache first
    const cacheKey = this.cacheService.buildCacheKey(criteria);
    const cached = await this.cacheService.get<ScoredRepository[]>(cacheKey);

    if (cached) {
      const queryTimeMs = Date.now() - startTime;
      this.logger.debug(`Cache hit for query: ${cacheKey}`);
      return { repositories: cached, cached: true, queryTimeMs };
    }

    // Cache miss - fetch from GitHub
    this.logger.log('Fetching repositories from GitHub API');
    const repositories = await this.githubService.searchRepositories(criteria);

    // Score repositories
    this.logger.log(`Scoring ${repositories.length} repositories`);
    const scoredRepositories =
      await this.scoringService.scoreRepositories(repositories);

    // Sort by score descending
    scoredRepositories.sort((a, b) => b.score - a.score);

    // Cache results
    await this.cacheService.set(cacheKey, scoredRepositories);

    const queryTimeMs = Date.now() - startTime;
    this.logger.log(`Query completed in ${queryTimeMs}ms`);

    return { repositories: scoredRepositories, cached: false, queryTimeMs };
  }

  /**
   * Clear cache for specific query
   */
  async clearCache(criteria: RepositorySearchCriteria): Promise<void> {
    const cacheKey = this.cacheService.buildCacheKey(criteria);
    await this.cacheService.delete(cacheKey);
    this.logger.log(`Cache cleared for: ${cacheKey}`);
  }

  /**
   * Clear all repository caches
   */
  async clearAllCaches(): Promise<void> {
    await this.cacheService.clearAll('repositories:*');
    this.logger.log('All repository caches cleared');
  }
}
