import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AppService } from './app.service';

@ApiTags('health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Root endpoint' })
  @ApiResponse({
    status: 200,
    description: 'API information',
  })
  getRoot() {
    return {
      name: 'GitHub Repository Scorer API',
      version: '1.0.0',
      description: 'A scalable backend for scoring GitHub repositories',
      documentation: '/api/docs',
      endpoints: {
        health: '/health',
        repositories: '/api/repositories',
      },
    };
  }

  @Get('health')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Health check endpoint' })
  @ApiResponse({
    status: 200,
    description: 'Service is healthy',
  })
  getHealth() {
    return this.appService.getHealthStatus();
  }

  @Get('health/detailed')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Detailed health check with dependencies' })
  @ApiResponse({
    status: 200,
    description: 'Detailed health status',
  })
  async getDetailedHealth() {
    return this.appService.getDetailedHealthStatus();
  }
}
