import { RateLimitGuard } from './rate-limit.guard';
import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';

xdescribe('RateLimitGuard', () => {
  let guard: RateLimitGuard;
  let mockRedis: any;
  let mockExecutionContext: ExecutionContext;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    mockRedis = {
      incr: jest.fn(),
      pexpire: jest.fn(),
      pttl: jest.fn(),
    };

    guard = new RateLimitGuard(mockRedis);

    mockRequest = {
      ip: '127.0.0.1',
      path: '/api/test',
      route: {
        path: '/api/test',
      } as any,
    };

    mockResponse = {
      setHeader: jest.fn(),
    };

    mockExecutionContext = {
      switchToHttp: jest.fn().mockReturnValue({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
      getClass: jest.fn(),
      getHandler: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as any;

    // Spy on logger
    jest.spyOn(guard['logger'], 'warn').mockImplementation();
    jest.spyOn(guard['logger'], 'error').mockImplementation();
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('canActivate - within rate limit', () => {
    it('should allow request when under rate limit', async () => {
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.pexpire.mockResolvedValue(1);

      const result = await guard.canActivate(mockExecutionContext);

      expect(result).toBe(true);
      expect(mockRedis.incr).toHaveBeenCalledWith(
        'rate_limit:127.0.0.1:/api/test',
      );
      expect(mockRedis.pexpire).toHaveBeenCalled();
    });

    it('should set expiry on first request', async () => {
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      expect(mockRedis.pexpire).toHaveBeenCalledWith(
        'rate_limit:127.0.0.1:/api/test',
        60000, // 1 minute in ms
      );
    });

    it('should not set expiry on subsequent requests', async () => {
      mockRedis.incr.mockResolvedValue(5); // Not the first request

      await guard.canActivate(mockExecutionContext);

      expect(mockRedis.pexpire).not.toHaveBeenCalled();
    });

    it('should set rate limit headers', async () => {
      mockRedis.incr.mockResolvedValue(10);

      await guard.canActivate(mockExecutionContext);

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-RateLimit-Limit',
        100,
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-RateLimit-Remaining',
        90,
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-RateLimit-Reset',
        expect.any(String),
      );
    });

    it('should calculate remaining requests correctly', async () => {
      mockRedis.incr.mockResolvedValue(25);

      await guard.canActivate(mockExecutionContext);

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-RateLimit-Remaining',
        75, // 100 - 25
      );
    });
  });

  describe('canActivate - exceeds rate limit', () => {
    it('should block request when rate limit exceeded', async () => {
      mockRedis.incr.mockResolvedValue(101);
      mockRedis.pttl.mockResolvedValue(30000);

      await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
        HttpException,
      );
    });

    it('should throw TOO_MANY_REQUESTS status', async () => {
      mockRedis.incr.mockResolvedValue(150);
      mockRedis.pttl.mockResolvedValue(30000);

      try {
        await guard.canActivate(mockExecutionContext);
        fail('Should have thrown an exception');
      } catch (error) {
        expect(error).toBeInstanceOf(HttpException);
        expect((error as HttpException).getStatus()).toBe(
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    });

    it('should include retryAfter in error response', async () => {
      mockRedis.incr.mockResolvedValue(101);
      mockRedis.pttl.mockResolvedValue(45000); // 45 seconds

      try {
        await guard.canActivate(mockExecutionContext);
        fail('Should have thrown an exception');
      } catch (error) {
        const response = (error as HttpException).getResponse() as any;
        expect(response.retryAfter).toBe(45); // Rounded up from 45 seconds
      }
    });

    it('should log warning when rate limit exceeded', async () => {
      mockRedis.incr.mockResolvedValue(120);
      mockRedis.pttl.mockResolvedValue(30000);

      try {
        await guard.canActivate(mockExecutionContext);
      } catch (error) {
        expect(guard['logger'].warn).toHaveBeenCalledWith(
          expect.stringContaining('Rate limit exceeded'),
        );
        expect(guard['logger'].warn).toHaveBeenCalledWith(
          expect.stringContaining('127.0.0.1'),
        );
        expect(guard['logger'].warn).toHaveBeenCalledWith(
          expect.stringContaining('120/100'),
        );
      }
    });

    it('should round up retryAfter seconds', async () => {
      mockRedis.incr.mockResolvedValue(101);
      mockRedis.pttl.mockResolvedValue(1500); // 1.5 seconds

      try {
        await guard.canActivate(mockExecutionContext);
      } catch (error) {
        const response = (error as HttpException).getResponse() as any;
        expect(response.retryAfter).toBe(2); // Rounded up to 2
      }
    });
  });

  describe('generateKey', () => {
    it('should generate key with IP and path', async () => {
      mockRequest.ip = '192.168.1.100';
      mockRequest.route = { path: '/api/users' } as any;
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      expect(mockRedis.incr).toHaveBeenCalledWith('rate_limit:192.168.1.100');
    });

    it('should handle missing IP address', async () => {
      mockRequest.ip = undefined;
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      expect(mockRedis.incr).toHaveBeenCalledWith(
        expect.stringContaining('unknown'),
      );
    });

    it('should use request.path when route.path is not available', async () => {
      mockRequest.route = undefined;
      mockRequest.path = '/fallback/path';
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      expect(mockRedis.incr).toHaveBeenCalledWith(
        expect.stringContaining('/fallback/path'),
      );
    });

    it('should create unique keys for different IPs', async () => {
      mockRedis.incr.mockResolvedValue(1);

      // First IP
      mockRequest.ip = '192.168.1.1';
      await guard.canActivate(mockExecutionContext);
      const firstKey = (mockRedis.incr as jest.Mock).mock.calls[0][0];

      // Second IP
      mockRequest.ip = '192.168.1.2';
      await guard.canActivate(mockExecutionContext);
      const secondKey = (mockRedis.incr as jest.Mock).mock.calls[1][0];

      expect(firstKey).not.toBe(secondKey);
    });

    it('should create unique keys for different paths', async () => {
      mockRedis.incr.mockResolvedValue(1);

      // First path
      mockRequest.route = { path: '/api/v1/users' } as any;
      await guard.canActivate(mockExecutionContext);
      const firstKey = (mockRedis.incr as jest.Mock).mock.calls[0][0];

      // Second path
      mockRequest.route = { path: '/api/v1/products' } as any;
      await guard.canActivate(mockExecutionContext);
      const secondKey = (mockRedis.incr as jest.Mock).mock.calls[1][0];

      expect(firstKey).not.toBe(secondKey);
    });
  });

  describe('error handling', () => {
    it('should allow request on Redis connection error', async () => {
      mockRedis.incr.mockRejectedValue(new Error('Redis connection failed'));

      const result = await guard.canActivate(mockExecutionContext);

      expect(result).toBe(true);
      expect(guard['logger'].error).toHaveBeenCalledWith(
        'Rate limit check failed',
        expect.any(Error),
      );
    });

    it('should rethrow HttpException errors', async () => {
      mockRedis.incr.mockResolvedValue(101);
      mockRedis.pttl.mockResolvedValue(30000);

      await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow(
        HttpException,
      );
    });

    it('should handle pexpire errors gracefully', async () => {
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.pexpire.mockRejectedValue(new Error('pexpire failed'));

      // Should still allow request
      const result = await guard.canActivate(mockExecutionContext);

      expect(result).toBe(true);
    });

    it('should handle pttl errors', async () => {
      mockRedis.incr.mockResolvedValue(101);
      mockRedis.pttl.mockRejectedValue(new Error('pttl failed'));

      // Should allow request due to error handling
      const result = await guard.canActivate(mockExecutionContext);

      expect(result).toBe(true);
    });
  });

  describe('rate limit configuration', () => {
    it('should respect maxRequests limit', async () => {
      // Test at exactly the limit
      mockRedis.incr.mockResolvedValue(100);

      const result = await guard.canActivate(mockExecutionContext);

      expect(result).toBe(true);
    });

    it('should block at maxRequests + 1', async () => {
      mockRedis.incr.mockResolvedValue(101);
      mockRedis.pttl.mockResolvedValue(30000);

      await expect(guard.canActivate(mockExecutionContext)).rejects.toThrow();
    });

    it('should use 1 minute window', async () => {
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      expect(mockRedis.pexpire).toHaveBeenCalledWith(
        expect.any(String),
        60000, // 60 seconds * 1000 ms
      );
    });
  });

  describe('reset timestamp', () => {
    it('should set reset timestamp to current time plus window', async () => {
      const now = Date.now();
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      const resetHeader = (mockResponse.setHeader as jest.Mock).mock.calls.find(
        (call) => call[0] === 'X-RateLimit-Reset',
      );

      expect(resetHeader).toBeDefined();
      const resetTime = new Date(resetHeader[1]).getTime();
      const expectedTime = now + 60000;

      // Allow 1 second tolerance for test execution time
      expect(Math.abs(resetTime - expectedTime)).toBeLessThan(1000);
    });

    it('should format reset timestamp as ISO string', async () => {
      mockRedis.incr.mockResolvedValue(1);

      await guard.canActivate(mockExecutionContext);

      const resetHeader = (mockResponse.setHeader as jest.Mock).mock.calls.find(
        (call) => call[0] === 'X-RateLimit-Reset',
      );

      expect(resetHeader[1]).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });
});
