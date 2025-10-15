import {
  Controller,
  Get,
  Query,
  HttpCode,
  HttpStatus,
  ValidationPipe,
  UsePipes,
  Delete,
  Logger,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBadRequestResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import { RepositoriesService } from './repositories.service';
import { SearchRepositoriesDto } from './dto/search-repositories.dto';
import { SearchRepositoriesResponseDto } from './dto/repository-response.dto';
import { BaselineConfigService } from '../../config/baseline-config.service';

@ApiTags('repositories')
@Controller('repositories')
@UsePipes(new ValidationPipe({ transform: true }))
export class RepositoriesController {
  private readonly logger = new Logger(RepositoriesController.name);

  constructor(
    private readonly repositoriesService: RepositoriesService,
    private readonly baselineConfig: BaselineConfigService,
  ) {}

  @Get('score')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Search and score GitHub repositories',
    description:
      'Fetches repositories from GitHub based on criteria and calculates popularity scores',
  })
  @ApiResponse({
    status: 200,
    description: 'Repositories successfully scored',
    type: SearchRepositoriesResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request parameters',
  })
  @ApiInternalServerErrorResponse({
    description: 'Internal server error',
  })
  async searchAndScore(
    @Query() dto: SearchRepositoriesDto,
  ): Promise<SearchRepositoriesResponseDto> {
    this.logger.log(
      `Searching repositories: createdAfter=${dto.createdAfter}, language=${dto.language}, limit=${dto.limit}`,
    );

    const { repositories, cached, queryTimeMs } =
      await this.repositoriesService.searchAndScoreRepositories(dto);

    const baselines = await this.baselineConfig.getBaselines();

    return {
      data: repositories,
      metadata: {
        total: repositories.length,
        limit: dto.limit || 30,
        cached,
        queryTimeMs,
        normalization: {
          method: baselines.source,
          maxStars: baselines.maxStars,
          maxForks: baselines.maxForks,
        },
      },
    };
  }

  @Delete('cache')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Clear all repository caches',
    description: 'Invalidates all cached repository search results',
  })
  @ApiResponse({
    status: 204,
    description: 'Cache cleared successfully',
  })
  async clearCache(): Promise<void> {
    this.logger.log('Clearing all repository caches');
    await this.repositoriesService.clearAllCaches();
  }
}
