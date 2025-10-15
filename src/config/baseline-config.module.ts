import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BaselineConfigService } from './baseline-config.service';

@Module({
  imports: [ConfigModule],
  providers: [BaselineConfigService],
  exports: [BaselineConfigService],
})
export class BaselineConfigModule {}
