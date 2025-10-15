import { Injectable, Logger } from '@nestjs/common';
import {
  Repository,
  ScoredRepository,
} from '../../modules/repositories/interfaces/repository.interface';
import { BaselineConfigService } from '../../config/baseline-config.service';

@Injectable()
export class ScoringService {
  private readonly logger = new Logger(ScoringService.name);

  // Scoring weights
  private readonly STAR_WEIGHT = 0.5; // 50%
  private readonly FORK_WEIGHT = 0.3; // 30%
  private readonly RECENCY_WEIGHT = 0.2; // 20%

  // Recency decay rate (0.003 = ~50% score after 230 days)
  private readonly RECENCY_DECAY_RATE = 0.003;

  constructor(private readonly baselineConfig: BaselineConfigService) {}

  /**
   * Score multiple repositories
   */
  async scoreRepositories(
    repositories: Repository[],
  ): Promise<ScoredRepository[]> {
    const baselines = await this.baselineConfig.getBaselines();

    this.logger.debug(
      `Scoring ${repositories.length} repositories with baselines: maxStars=${baselines.maxStars}, maxForks=${baselines.maxForks}`,
    );

    return repositories.map((repo) =>
      this.scoreRepository(repo, baselines.maxStars, baselines.maxForks),
    );
  }

  /**
   * Score a single repository
   */
  private scoreRepository(
    repo: Repository,
    maxStars: number,
    maxForks: number,
  ): ScoredRepository {
    const starScore = this.calculateStarScore(repo.stars, maxStars);
    const forkScore = this.calculateForkScore(repo.forks, maxForks);
    const recencyScore = this.calculateRecencyScore(repo.updatedAt);

    const totalScore =
      starScore * this.STAR_WEIGHT +
      forkScore * this.FORK_WEIGHT +
      recencyScore * this.RECENCY_WEIGHT;

    return {
      ...repo,
      score: totalScore,
      scoreBreakdown: {
        starScore,
        forkScore,
        recencyScore,
      },
    };
  }

  /**
   * Calculate star score using logarithmic normalization (0-1)
   */
  private calculateStarScore(stars: number, maxStars: number): number {
    if (stars <= 0) return 0;

    // Logarithmic scale to prevent extreme values from dominating
    const normalized = Math.log10(stars + 1) / Math.log10(maxStars + 1);

    // Cap at 1.0 for repos that exceed maxStars
    return Math.min(normalized, 1);
  }

  /**
   * Calculate fork score using logarithmic normalization (0-1)
   */
  private calculateForkScore(forks: number, maxForks: number): number {
    if (forks <= 0) return 0;

    // Logarithmic scale
    const normalized = Math.log10(forks + 1) / Math.log10(maxForks + 1);

    // Cap at 1.0
    return Math.min(normalized, 1);
  }

  /**
   * Calculate recency score using exponential decay (0-1)
   */
  private calculateRecencyScore(updatedAt: Date): number {
    const daysSinceUpdate = this.getDaysSince(updatedAt);

    // Exponential decay: e^(-decay_rate × days)
    // Recent repos get score close to 1.0
    // After ~230 days: ~0.5 score
    // After ~460 days: ~0.25 score
    const score = Math.exp(-this.RECENCY_DECAY_RATE * daysSinceUpdate);

    return Math.max(0, Math.min(score, 1));
  }

  /**
   * Calculate days since a given date
   */
  private getDaysSince(date: Date): number {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      this.logger.warn(
        'Invalid date provided to getDaysSince, using current date',
      );
      return 0; // Treat as very recent if date is missing
    }
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    return diffMs / (1000 * 60 * 60 * 24);
  }

  /**
   * Get scoring configuration info
   */
  getScoringInfo() {
    return {
      weights: {
        stars: this.STAR_WEIGHT,
        forks: this.FORK_WEIGHT,
        recency: this.RECENCY_WEIGHT,
      },
      recencyDecayRate: this.RECENCY_DECAY_RATE,
      halfLifeDays: Math.log(2) / this.RECENCY_DECAY_RATE,
    };
  }
}
