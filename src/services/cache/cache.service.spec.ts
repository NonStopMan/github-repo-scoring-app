/* eslint-disable @typescript-eslint/no-unsafe-call */

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CacheService } from './cache.service';
import { RepositorySearchCriteria } from '../../modules/repositories/interfaces/repository.interface';

describe('CacheService', () => {
  let service: CacheService;
  let mockRedis: any;

  const mockConfigService = {
    get: jest.fn((key: string, defaultValue?: any) => {
      if (key === 'app.queryCacheTtl') {
        return 3600;
      }
      return defaultValue;
    }),
  };

  beforeEach(async () => {
    mockRedis = {
      get: jest.fn(),
      setex: jest.fn(),
      del: jest.fn(),
      keys: jest.fn(),
      exists: jest.fn(),
      ttl: jest.fn(),
      dbsize: jest.fn(),
      info: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CacheService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: 'RedisModule:default',
          useValue: mockRedis,
        },
      ],
    }).compile();

    service = module.get<CacheService>(CacheService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('buildCacheKey', () => {
    it('should build cache key from search criteria', () => {
      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
        language: 'typescript',
        limit: 50,
        sort: 'stars',
      };

      const key = service.buildCacheKey(criteria);

      expect(key).toBe('repositories:2024-01-01:typescript:50:stars');
    });

    it('should use defaults for optional fields', () => {
      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-06-15'),
      };

      const key = service.buildCacheKey(criteria);

      expect(key).toBe('repositories:2024-06-15:all:30:stars');
    });

    it('should handle different sort options', () => {
      const criteria: RepositorySearchCriteria = {
        createdAfter: new Date('2024-01-01'),
        sort: 'forks',
      };

      const key = service.buildCacheKey(criteria);

      expect(key).toContain(':forks');
    });
  });

  describe('get', () => {
    it('should return cached value', async () => {
      const cachedData = [{ name: 'test-repo', score: 0.85 }];
      mockRedis.get.mockResolvedValue(JSON.stringify(cachedData));

      const result = await service.get('test-key');

      expect(mockRedis.get).toHaveBeenCalledWith('test-key');
      expect(result).toEqual(cachedData);
    });

    it('should return null if cache key does not exist', async () => {
      mockRedis.get.mockResolvedValue(null);

      const result = await service.get('non-existent-key');

      expect(result).toBeNull();
    });

    it('should revive Date objects from cached JSON', async () => {
      const cachedData = {
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-10-01T00:00:00.000Z',
        name: 'test-repo',
      };
      mockRedis.get.mockResolvedValue(JSON.stringify(cachedData));

      const result = await service.get<any>('test-key');

      expect(result.createdAt).toBeInstanceOf(Date);
      expect(result.updatedAt).toBeInstanceOf(Date);
      expect(result.name).toBe('test-repo');
    });

    it('should handle arrays with Date objects', async () => {
      const cachedData = [
        {
          name: 'repo1',
          createdAt: '2024-01-01T00:00:00.000Z',
        },
        {
          name: 'repo2',
          updatedAt: '2024-06-01T00:00:00.000Z',
        },
      ];
      mockRedis.get.mockResolvedValue(JSON.stringify(cachedData));

      const result = (await service.get<any[]>('test-key')) as any[];

      expect(Array.isArray(result)).toBe(true);
      expect(result[0]['createdAt']).toBeInstanceOf(Date);
      expect(result[1]['updatedAt']).toBeInstanceOf(Date);
    });

    it('should return null on error', async () => {
      mockRedis.get.mockRejectedValue(new Error('Redis error'));

      const result = await service.get('test-key');

      expect(result).toBeNull();
    });
  });

  describe('set', () => {
    it('should cache value with default TTL', async () => {
      const data = { name: 'test-repo', score: 0.85 };
      mockRedis.setex.mockResolvedValue('OK');

      await service.set('test-key', data);

      expect(mockRedis.setex).toHaveBeenCalledWith(
        'test-key',
        3600,
        JSON.stringify(data),
      );
    });

    it('should cache value with custom TTL', async () => {
      const data = { name: 'test-repo' };
      const customTtl = 7200;
      mockRedis.setex.mockResolvedValue('OK');

      await service.set('test-key', data, customTtl);

      expect(mockRedis.setex).toHaveBeenCalledWith(
        'test-key',
        customTtl,
        JSON.stringify(data),
      );
    });

    it('should handle errors gracefully', async () => {
      mockRedis.setex.mockRejectedValue(new Error('Redis error'));

      await expect(
        service.set('test-key', { data: 'test' }),
      ).resolves.not.toThrow();
    });
  });

  describe('delete', () => {
    it('should delete cache key', async () => {
      mockRedis.del.mockResolvedValue(1);

      await service.delete('test-key');

      expect(mockRedis.del).toHaveBeenCalledWith('test-key');
    });

    it('should handle errors gracefully', async () => {
      mockRedis.del.mockRejectedValue(new Error('Redis error'));

      await expect(service.delete('test-key')).resolves.not.toThrow();
    });
  });

  describe('clearAll', () => {
    it('should clear all keys matching pattern', async () => {
      const keys = [
        'repositories:key1',
        'repositories:key2',
        'repositories:key3',
      ];
      mockRedis.keys.mockResolvedValue(keys);
      mockRedis.del.mockResolvedValue(3);

      await service.clearAll('repositories:*');

      expect(mockRedis.keys).toHaveBeenCalledWith('repositories:*');
      expect(mockRedis.del).toHaveBeenCalledWith(...keys);
    });

    it('should handle no matching keys', async () => {
      mockRedis.keys.mockResolvedValue([]);

      await service.clearAll('repositories:*');

      expect(mockRedis.keys).toHaveBeenCalled();
      expect(mockRedis.del).not.toHaveBeenCalled();
    });

    it('should handle errors gracefully', async () => {
      mockRedis.keys.mockRejectedValue(new Error('Redis error'));

      await expect(service.clearAll('repositories:*')).resolves.not.toThrow();
    });
  });

  describe('exists', () => {
    it('should return true if key exists', async () => {
      mockRedis.exists.mockResolvedValue(1);

      const result = await service.exists('test-key');

      expect(result).toBe(true);
      expect(mockRedis.exists).toHaveBeenCalledWith('test-key');
    });

    it('should return false if key does not exist', async () => {
      mockRedis.exists.mockResolvedValue(0);

      const result = await service.exists('test-key');

      expect(result).toBe(false);
    });

    it('should return false on error', async () => {
      mockRedis.exists.mockRejectedValue(new Error('Redis error'));

      const result = await service.exists('test-key');

      expect(result).toBe(false);
    });
  });

  describe('getTtl', () => {
    it('should return TTL for a key', async () => {
      mockRedis.ttl.mockResolvedValue(3600);

      const result = await service.getTtl('test-key');

      expect(result).toBe(3600);
      expect(mockRedis.ttl).toHaveBeenCalledWith('test-key');
    });

    it('should return -1 on error', async () => {
      mockRedis.ttl.mockRejectedValue(new Error('Redis error'));

      const result = await service.getTtl('test-key');

      expect(result).toBe(-1);
    });
  });

  describe('getStats', () => {
    it('should return cache statistics', async () => {
      const mockInfo =
        'keyspace_hits:1000\nkeyspace_misses:200\nused_memory_human:5.2M';
      mockRedis.dbsize.mockResolvedValue(150);
      mockRedis.info.mockImplementation((section: string) => {
        if (section === 'stats') {
          return Promise.resolve(mockInfo);
        }
        if (section === 'memory') {
          return Promise.resolve('used_memory_human:5.2M');
        }
        return Promise.resolve('');
      });

      const result = await service.getStats();

      expect(result.keys).toBe(150);
      expect(result.memoryUsed).toBe('5.2M');
      expect(result.hitRate).toBeCloseTo(0.83, 2); // 1000/(1000+200) = 0.833...
    });

    it('should handle missing stats gracefully', async () => {
      mockRedis.dbsize.mockResolvedValue(0);
      mockRedis.info.mockResolvedValue('');

      const result = await service.getStats();

      expect(result.keys).toBe(0);
      expect(result.hitRate).toBe(0);
    });

    it('should return default values on error', async () => {
      mockRedis.dbsize.mockRejectedValue(new Error('Redis error'));

      const result = await service.getStats();

      expect(result.keys).toBe(0);
      expect(result.memoryUsed).toBe('N/A');
      expect(result.hitRate).toBe(0);
    });
  });
});
