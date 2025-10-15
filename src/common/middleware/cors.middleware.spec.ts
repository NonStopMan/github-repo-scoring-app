/* eslint-disable @typescript-eslint/no-unsafe-call */
import { CorsMiddleware } from './cors.middleware';
import { Request, Response, NextFunction } from 'express';

describe('CorsMiddleware', () => {
  let middleware: CorsMiddleware;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;
  let originalEnv: string | undefined;

  beforeEach(() => {
    middleware = new CorsMiddleware();
    originalEnv = process.env.ALLOWED_ORIGINS;

    mockRequest = {
      method: 'GET',
      headers: {},
    };

    mockResponse = {
      setHeader: jest.fn(),
      sendStatus: jest.fn(),
    };

    mockNext = jest.fn();
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.ALLOWED_ORIGINS = originalEnv;
    } else {
      delete process.env.ALLOWED_ORIGINS;
    }
    jest.clearAllMocks();
  });

  describe('use - origin handling', () => {
    it('should allow all origins when ALLOWED_ORIGINS is *', () => {
      process.env.ALLOWED_ORIGINS = '*';
      mockRequest.headers!.origin = 'https://example.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Origin',
        'https://example.com',
      );
    });

    it('should allow specific origin when in allowed list', () => {
      process.env.ALLOWED_ORIGINS = 'https://example.com,https://test.com';
      mockRequest.headers!.origin = 'https://example.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Origin',
        'https://example.com',
      );
    });

    it('should not set origin header for disallowed origins', () => {
      process.env.ALLOWED_ORIGINS = 'https://allowed.com';
      mockRequest.headers!.origin = 'https://notallowed.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const originHeaderCalls = (
        mockResponse.setHeader as jest.Mock
      ).mock.calls.filter((call) => call[0] === 'Access-Control-Allow-Origin');

      expect(originHeaderCalls).toHaveLength(0);
    });

    it('should handle missing origin header', () => {
      process.env.ALLOWED_ORIGINS = 'https://example.com';
      mockRequest.headers = {};

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const originHeaderCalls = (
        mockResponse.setHeader as jest.Mock
      ).mock.calls.filter((call) => call[0] === 'Access-Control-Allow-Origin');

      expect(originHeaderCalls).toHaveLength(0);
    });

    it('should default to * when ALLOWED_ORIGINS not set', () => {
      delete process.env.ALLOWED_ORIGINS;
      mockRequest.headers!.origin = 'https://any-origin.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Origin',
        'https://any-origin.com',
      );
    });

    it('should handle multiple allowed origins', () => {
      const origins = [
        'https://app1.com',
        'https://app2.com',
        'https://app3.com',
      ];
      process.env.ALLOWED_ORIGINS = origins.join(',');

      origins.forEach((origin) => {
        jest.clearAllMocks();
        mockRequest.headers!.origin = origin;

        middleware.use(
          mockRequest as Request,
          mockResponse as Response,
          mockNext,
        );

        expect(mockResponse.setHeader).toHaveBeenCalledWith(
          'Access-Control-Allow-Origin',
          origin,
        );
      });
    });
  });

  describe('use - CORS headers', () => {
    beforeEach(() => {
      process.env.ALLOWED_ORIGINS = '*';
      mockRequest.headers!.origin = 'https://example.com';
    });

    it('should set Access-Control-Allow-Methods header', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Methods',
        'GET, POST, PUT, DELETE, PATCH, OPTIONS',
      );
    });

    it('should set Access-Control-Allow-Headers header', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Headers',
        'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Request-Id',
      );
    });

    it('should set Access-Control-Allow-Credentials header', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Credentials',
        'true',
      );
    });

    it('should set Access-Control-Max-Age header', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Max-Age',
        '86400',
      );
    });

    it('should set all required CORS headers', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledTimes(5);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Origin',
        expect.any(String),
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Methods',
        expect.any(String),
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Headers',
        expect.any(String),
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Credentials',
        expect.any(String),
      );
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Max-Age',
        expect.any(String),
      );
    });
  });

  describe('use - OPTIONS requests', () => {
    beforeEach(() => {
      process.env.ALLOWED_ORIGINS = '*';
      mockRequest.headers!.origin = 'https://example.com';
    });

    it('should send 204 status for OPTIONS request', () => {
      mockRequest.method = 'OPTIONS';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.sendStatus).toHaveBeenCalledWith(204);
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should call next() for non-OPTIONS requests', () => {
      const methods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];

      methods.forEach((method) => {
        jest.clearAllMocks();
        mockRequest.method = method;

        middleware.use(
          mockRequest as Request,
          mockResponse as Response,
          mockNext,
        );

        expect(mockResponse.sendStatus).not.toHaveBeenCalled();
        expect(mockNext).toHaveBeenCalledTimes(1);
      });
    });

    it('should set CORS headers before sending OPTIONS response', () => {
      mockRequest.method = 'OPTIONS';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalled();
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(204);
    });
  });

  describe('origin validation', () => {
    it('should validate exact origin match', () => {
      process.env.ALLOWED_ORIGINS = 'https://example.com';
      mockRequest.headers!.origin = 'https://example.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Origin',
        'https://example.com',
      );
    });

    it('should not allow subdomain when not specified', () => {
      process.env.ALLOWED_ORIGINS = 'https://example.com';
      mockRequest.headers!.origin = 'https://sub.example.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const originHeaderCalls = (
        mockResponse.setHeader as jest.Mock
      ).mock.calls.filter((call) => call[0] === 'Access-Control-Allow-Origin');

      expect(originHeaderCalls).toHaveLength(0);
    });

    it('should handle http and https separately', () => {
      process.env.ALLOWED_ORIGINS = 'https://example.com';
      mockRequest.headers!.origin = 'http://example.com';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const originHeaderCalls = (
        mockResponse.setHeader as jest.Mock
      ).mock.calls.filter((call) => call[0] === 'Access-Control-Allow-Origin');

      expect(originHeaderCalls).toHaveLength(0);
    });

    it('should handle origins with ports', () => {
      process.env.ALLOWED_ORIGINS = 'http://localhost:3000';
      mockRequest.headers!.origin = 'http://localhost:3000';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'Access-Control-Allow-Origin',
        'http://localhost:3000',
      );
    });

    it('should not match different ports', () => {
      process.env.ALLOWED_ORIGINS = 'http://localhost:3000';
      mockRequest.headers!.origin = 'http://localhost:4000';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const originHeaderCalls = (
        mockResponse.setHeader as jest.Mock
      ).mock.calls.filter((call) => call[0] === 'Access-Control-Allow-Origin');

      expect(originHeaderCalls).toHaveLength(0);
    });
  });

  describe('allowed methods', () => {
    beforeEach(() => {
      process.env.ALLOWED_ORIGINS = '*';
      mockRequest.headers!.origin = 'https://example.com';
    });

    it('should include all standard HTTP methods', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const methodsCall = (mockResponse.setHeader as jest.Mock).mock.calls.find(
        (call) => call[0] === 'Access-Control-Allow-Methods',
      );

      const methods = methodsCall![1].split(', ');
      expect(methods).toContain('GET');
      expect(methods).toContain('POST');
      expect(methods).toContain('PUT');
      expect(methods).toContain('DELETE');
      expect(methods).toContain('PATCH');
      expect(methods).toContain('OPTIONS');
    });
  });

  describe('allowed headers', () => {
    beforeEach(() => {
      process.env.ALLOWED_ORIGINS = '*';
      mockRequest.headers!.origin = 'https://example.com';
    });

    it('should include common headers', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const headersCall = (mockResponse.setHeader as jest.Mock).mock.calls.find(
        (call) => call[0] === 'Access-Control-Allow-Headers',
      );

      const headers = headersCall![1];
      expect(headers).toContain('Content-Type');
      expect(headers).toContain('Authorization');
      expect(headers).toContain('X-Request-Id');
    });
  });
});
