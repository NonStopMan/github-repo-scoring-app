import {
  IsDateString,
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SearchRepositoriesDto {
  @ApiProperty({
    description: 'Filter repositories created after this date',
    example: '2024-01-01',
    type: String,
  })
  @IsDateString()
  createdAfter: string;

  @ApiPropertyOptional({
    description: 'Programming language filter',
    example: 'typescript',
    type: String,
  })
  @IsOptional()
  @IsString()
  language?: string;

  @ApiPropertyOptional({
    description: 'Maximum number of repositories to return',
    example: 30,
    minimum: 1,
    maximum: 100,
    default: 30,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 30;

  @ApiPropertyOptional({
    description: 'Sort order for GitHub search',
    enum: ['stars', 'forks', 'updated'],
    default: 'stars',
  })
  @IsOptional()
  @IsIn(['stars', 'forks', 'updated'])
  sort?: 'stars' | 'forks' | 'updated' = 'stars';
}
