import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigService } from '@nestjs/config';
import { BaselineConfigService } from './config/baseline-config.service';
import { CacheService } from './services/cache/cache.service';
import axios from 'axios';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('AppController', () => {
  let appController: AppController;
  let appService: AppService;

  const mockConfigService = {
    get: jest.fn((key: string) => {
      const config = {
        'app.nodeEnv': 'test',
        'app.githubUrl': 'https://api.github.com',
        'app.githubToken': 'test-token',
        'app.githubApiTimeout': 10000,
        'app.baselineCacheTtl': 86400,
        'app.queryCacheTtl': 3600,
      };
      return config[key];
    }),
  };

  const mockRedis = {
    get: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    keys: jest.fn(),
    exists: jest.fn(),
    ttl: jest.fn(),
    dbsize: jest.fn(),
    info: jest.fn(),
    ping: jest.fn().mockResolvedValue('PONG'),
  };

  const mockAxiosInstance = {
    get: jest.fn(),
  };

  beforeEach(async () => {
    mockedAxios.create.mockReturnValue(mockAxiosInstance as any);

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: 'RedisModule:default',
          useValue: mockRedis,
        },
        BaselineConfigService,
        CacheService,
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
    appService = app.get<AppService>(AppService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getRoot', () => {
    it('should return API information', () => {
      const result = appController.getRoot();

      expect(result).toHaveProperty('name');
      expect(result).toHaveProperty('version');
      expect(result).toHaveProperty('description');
      expect(result).toHaveProperty('documentation');
      expect(result).toHaveProperty('endpoints');
      expect(result.name).toBe('GitHub Repository Scorer API');
    });
  });

  describe('getHealth', () => {
    it('should return health check info', () => {
      const result = appController.getHealth();

      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('timestamp');
      expect(result).toHaveProperty('uptime');
      expect(result).toHaveProperty('environment');
      expect(result.status).toBe('ok');
      expect(result.environment).toBe('test');
    });
  });

  describe('getDetailedHealth', () => {
    it('should return detailed health check info', async () => {
      mockRedis.ping.mockResolvedValue('PONG');
      mockRedis.get.mockResolvedValue(
        JSON.stringify({
          maxStars: 100000,
          maxForks: 50000,
          fetchedAt: new Date().toISOString(),
          source: 'cache',
        }),
      );
      mockRedis.ttl.mockResolvedValue(3600);
      mockRedis.dbsize.mockResolvedValue(10);
      mockRedis.info.mockResolvedValue(
        'keyspace_hits:100\nkeyspace_misses:20\nused_memory_human:5M',
      );

      const result = await appController.getDetailedHealth();

      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('dependencies');
      expect(result).toHaveProperty('cache');
      expect(result).toHaveProperty('memory');
      expect(result.dependencies).toHaveProperty('redis');
      expect(result.dependencies).toHaveProperty('baselines');
    });
  });
});
