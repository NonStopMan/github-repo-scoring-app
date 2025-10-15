import { ApiProperty } from '@nestjs/swagger';

export class RepositoryDto {
  @ApiProperty({ example: 'awesome-project' })
  name: string;

  @ApiProperty({ example: 'organization/awesome-project' })
  fullName: string;

  @ApiProperty({ example: 'organization' })
  owner: string;

  @ApiProperty({ example: 'An awesome open source project', nullable: true })
  description: string | null;

  @ApiProperty({ example: 45000 })
  stars: number;

  @ApiProperty({ example: 8500 })
  forks: number;

  @ApiProperty({ example: 1200 })
  watchers: number;

  @ApiProperty({ example: 156 })
  openIssues: number;

  @ApiProperty({ example: 'typescript', nullable: true })
  language: string | null;

  @ApiProperty({ example: '2024-01-15T10:30:00Z' })
  createdAt: Date;

  @ApiProperty({ example: '2024-10-10T14:20:00Z' })
  updatedAt: Date;

  @ApiProperty({ example: 'https://github.com/organization/awesome-project' })
  url: string;

  @ApiProperty({ example: 'https://awesome-project.com', nullable: true })
  homepage: string | null;

  @ApiProperty({
    example: 0.8734,
    description: 'Popularity score (0-1 range)',
  })
  score: number;

  @ApiProperty({
    example: {
      starScore: 0.892,
      forkScore: 0.845,
      recencyScore: 0.921,
    },
    description: 'Score breakdown by component',
  })
  scoreBreakdown: {
    starScore: number;
    forkScore: number;
    recencyScore: number;
  };
}

export class SearchRepositoriesResponseDto {
  @ApiProperty({ type: [RepositoryDto] })
  data: RepositoryDto[];

  @ApiProperty({
    example: {
      total: 30,
      limit: 30,
      cached: false,
      queryTimeMs: 234,
      normalization: {
        method: 'global_baseline',
        maxStars: 85000,
        maxForks: 25000,
      },
    },
  })
  metadata: {
    total: number;
    limit: number;
    cached: boolean;
    queryTimeMs: number;
    normalization: {
      method: string;
      maxStars: number;
      maxForks: number;
    };
  };
}
