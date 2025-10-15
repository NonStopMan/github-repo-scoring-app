import { Module } from '@nestjs/common';
import { RepositoriesController } from './repositories.controller';
import { RepositoriesService } from './repositories.service';
import { BaselineConfigModule } from '../../config/baseline-config.module';
import { ScoringModule } from 'src/services/scoring/scoring.module';
import { GitHubModule } from 'src/services/github/github.module';
import { CacheModule } from 'src/services/cache/cache.module';

@Module({
  imports: [GitHubModule, ScoringModule, CacheModule, BaselineConfigModule],
  controllers: [RepositoriesController],
  providers: [RepositoriesService],
  exports: [RepositoriesService],
})
export class RepositoriesModule {}
