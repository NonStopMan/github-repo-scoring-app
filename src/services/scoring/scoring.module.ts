import { Module } from '@nestjs/common';
import { BaselineConfigModule } from '../../config/baseline-config.module';
import { ScoringService } from './scoring.service';

@Module({
  imports: [BaselineConfigModule],
  providers: [ScoringService],
  exports: [ScoringService],
})
export class ScoringModule {}
