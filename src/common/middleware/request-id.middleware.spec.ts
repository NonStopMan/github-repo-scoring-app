import { RequestIdMiddleware } from './request-id.middleware';
import { Request, Response, NextFunction } from 'express';
import * as uuid from 'uuid';

jest.mock('uuid');

describe('RequestIdMiddleware', () => {
  let middleware: RequestIdMiddleware;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    middleware = new RequestIdMiddleware();

    mockRequest = {
      headers: {},
    };

    mockResponse = {
      setHeader: jest.fn(),
    };

    mockNext = jest.fn();

    // Mock uuid.v4 to return predictable values
    (uuid.v4 as jest.Mock) = jest.fn(() => 'test-uuid-1234');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('use', () => {
    it('should generate UUID when no x-request-id header provided', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(uuid.v4).toHaveBeenCalled();
      expect((mockRequest as any).id).toBe('test-uuid-1234');
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-Request-Id',
        'test-uuid-1234',
      );
    });

    it('should use existing x-request-id from headers', () => {
      mockRequest.headers!['x-request-id'] = 'existing-request-id';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(uuid.v4).not.toHaveBeenCalled();
      expect((mockRequest as any).id).toBe('existing-request-id');
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-Request-Id',
        'existing-request-id',
      );
    });

    it('should attach request ID to request object', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect((mockRequest as any).id).toBeDefined();
      expect(typeof (mockRequest as any).id).toBe('string');
    });

    it('should add X-Request-Id to response headers', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-Request-Id',
        expect.any(String),
      );
    });

    it('should call next middleware', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(mockNext).toHaveBeenCalledWith();
    });

    it('should handle array value for x-request-id header', () => {
      mockRequest.headers!['x-request-id'] = ['first-id', 'second-id'] as any;

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      // Should use the array (Express typically takes the first value)
      expect((mockRequest as any).id).toEqual(['first-id', 'second-id']);
    });

    it('should generate unique UUIDs for multiple requests', () => {
      let callCount = 0;
      (uuid.v4 as jest.Mock) = jest.fn(() => `uuid-${++callCount}`);

      // First request
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );
      const firstId = (mockRequest as any).id;

      // Second request
      const mockRequest2 = { headers: {} } as Partial<Request>;
      const mockResponse2 = { setHeader: jest.fn() } as Partial<Response>;
      middleware.use(
        mockRequest2 as Request,
        mockResponse2 as Response,
        mockNext,
      );
      const secondId = (mockRequest2 as any).id;

      expect(firstId).not.toBe(secondId);
      expect(firstId).toBe('uuid-1');
      expect(secondId).toBe('uuid-2');
    });

    it('should preserve existing request ID for tracing', () => {
      const tracingId = 'trace-xyz-789';
      mockRequest.headers!['x-request-id'] = tracingId;

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect((mockRequest as any).id).toBe(tracingId);
      expect(mockResponse.setHeader).toHaveBeenCalledWith(
        'X-Request-Id',
        tracingId,
      );
    });

    it('should handle empty string x-request-id', () => {
      mockRequest.headers!['x-request-id'] = '';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      // Empty string is falsy, so should generate UUID
      expect(uuid.v4).toHaveBeenCalled();
      expect((mockRequest as any).id).toBe('test-uuid-1234');
    });

    it('should handle case-insensitive header names', () => {
      // Express normalizes headers to lowercase
      mockRequest.headers!['x-request-id'] = 'custom-id';

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect((mockRequest as any).id).toBe('custom-id');
    });

    it('should work with different UUID formats', () => {
      (uuid.v4 as jest.Mock) = jest
        .fn()
        .mockReturnValue('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      expect((mockRequest as any).id).toBe(
        'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      );
    });

    it('should maintain the same ID in request and response', () => {
      middleware.use(
        mockRequest as Request,
        mockResponse as Response,
        mockNext,
      );

      const requestId = (mockRequest as any).id;
      const responseHeaderCall = (mockResponse.setHeader as jest.Mock).mock
        .calls[0];

      expect(responseHeaderCall[0]).toBe('X-Request-Id');
      expect(responseHeaderCall[1]).toBe(requestId);
    });
  });

  describe('integration scenarios', () => {
    it('should work in request chain', () => {
      const requests = [
        { headers: {} },
        { headers: { 'x-request-id': 'custom-1' } },
        { headers: {} },
        { headers: { 'x-request-id': 'custom-2' } },
      ];

      let uuidCounter = 0;
      (uuid.v4 as jest.Mock) = jest.fn(() => `generated-${++uuidCounter}`);

      requests.forEach((req) => {
        const request = req as Partial<Request>;
        const response = { setHeader: jest.fn() } as Partial<Response>;
        const next = jest.fn();

        middleware.use(request as Request, response as Response, next);

        expect(next).toHaveBeenCalled();
        expect((request as any).id).toBeDefined();
        expect(response.setHeader).toHaveBeenCalledWith(
          'X-Request-Id',
          (request as any).id,
        );
      });
    });

    it('should not throw errors on missing properties', () => {
      const minimalRequest = { headers: {} } as Request;
      const minimalResponse = { setHeader: jest.fn() } as Partial<Response>;

      expect(() => {
        middleware.use(minimalRequest, minimalResponse as Response, mockNext);
      }).not.toThrow();
    });
  });
});
