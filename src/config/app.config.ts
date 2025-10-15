import { registerAs } from '@nestjs/config';
import { IsString, IsNumber, IsOptional, validateSync } from 'class-validator';
import { plainToClass } from 'class-transformer';

class EnvironmentVariables {
  @IsNumber()
  PORT: number = 3000;

  @IsString()
  NODE_ENV: string = 'development';

  @IsString()
  @IsOptional()
  GITHUB_TOKEN?: string;

  @IsString()
  REDIS_HOST: string = 'localhost';

  @IsNumber()
  REDIS_PORT: number = 6379;

  @IsString()
  @IsOptional()
  REDIS_PASSWORD?: string;

  @IsNumber()
  @IsOptional()
  BASELINE_CACHE_TTL?: number = 86400; // 24 hours

  @IsNumber()
  @IsOptional()
  QUERY_CACHE_TTL?: number = 3600; // 1 hour

  @IsNumber()
  @IsOptional()
  GITHUB_API_TIMEOUT?: number = 10000; // 10 seconds
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToClass(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  return validatedConfig;
}

export default registerAs('app', () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  githubUrl: process.env.GITHUB_API,
  githubToken: process.env.GITHUB_TOKEN,
  githubApiTimeout: parseInt(process.env.GITHUB_API_TIMEOUT || '10000', 10),
  baselineCacheTtl: parseInt(process.env.BASELINE_CACHE_TTL || '86400', 10),
  queryCacheTtl: parseInt(process.env.QUERY_CACHE_TTL || '3600', 10),
}));
