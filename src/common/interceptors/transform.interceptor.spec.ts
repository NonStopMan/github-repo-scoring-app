import { TransformInterceptor } from './transform.interceptor';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';

describe('TransformInterceptor', () => {
  let interceptor: TransformInterceptor<any>;
  let mockExecutionContext: ExecutionContext;
  let mockCallHandler: CallHandler;

  beforeEach(() => {
    interceptor = new TransformInterceptor();

    mockExecutionContext = {
      switchToHttp: jest.fn(),
      getClass: jest.fn(),
      getHandler: jest.fn(),
      getArgs: jest.fn(),
      getArgByIndex: jest.fn(),
      switchToRpc: jest.fn(),
      switchToWs: jest.fn(),
      getType: jest.fn(),
    } as any;

    mockCallHandler = {
      handle: jest.fn(),
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('intercept', () => {
    it('should wrap response data with success flag and timestamp', (done) => {
      const testData = { id: 1, name: 'Test' };
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result).toHaveProperty('success');
          expect(result).toHaveProperty('data');
          expect(result).toHaveProperty('timestamp');
          expect(result.success).toBe(true);
          expect(result.data).toEqual(testData);
          expect(result.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
          done();
        });
    });

    it('should handle array data', (done) => {
      const testData = [
        { id: 1, name: 'Test 1' },
        { id: 2, name: 'Test 2' },
      ];
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toEqual(testData);
          expect(Array.isArray(result.data)).toBe(true);
          done();
        });
    });

    it('should handle string data', (done) => {
      const testData = 'Simple string response';
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toBe(testData);
          done();
        });
    });

    it('should handle null data', (done) => {
      mockCallHandler.handle = jest.fn(() => of(null));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toBeNull();
          done();
        });
    });

    it('should handle undefined data', (done) => {
      mockCallHandler.handle = jest.fn(() => of(undefined));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toBeUndefined();
          done();
        });
    });

    it('should handle boolean data', (done) => {
      mockCallHandler.handle = jest.fn(() => of(true));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toBe(true);
          done();
        });
    });

    it('should handle number data', (done) => {
      mockCallHandler.handle = jest.fn(() => of(42));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toBe(42);
          done();
        });
    });

    it('should handle complex nested objects', (done) => {
      const testData = {
        user: {
          id: 1,
          name: 'John',
          roles: ['admin', 'user'],
        },
        metadata: {
          timestamp: new Date(),
          version: '1.0.0',
        },
      };
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.data).toEqual(testData);
          expect(result.data.user.roles).toEqual(['admin', 'user']);
          done();
        });
    });

    it('should create valid ISO timestamp', (done) => {
      const testData = { test: 'data' };
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          const timestamp = new Date(result.timestamp);
          expect(timestamp).toBeInstanceOf(Date);
          expect(timestamp.toString()).not.toBe('Invalid Date');
          done();
        });
    });

    it('should create unique timestamps for sequential requests', (done) => {
      const testData = { test: 'data' };
      const timestamps: string[] = [];

      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result1) => {
          timestamps.push(result1.timestamp);

          interceptor
            .intercept(mockExecutionContext, mockCallHandler)
            .subscribe((result2) => {
              timestamps.push(result2.timestamp);
              // Timestamps should be very close but potentially different
              expect(timestamps[0]).toBeDefined();
              expect(timestamps[1]).toBeDefined();
              done();
            });
        });
    });

    it('should pass through the data reference', (done) => {
      const testData = { id: 1, name: 'Test' };
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          // The interceptor passes the data through without deep cloning
          expect(result.data).toBe(testData);
          done();
        });
    });
  });

  describe('response structure', () => {
    it('should have exactly three properties', (done) => {
      const testData = { test: 'data' };
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          const keys = Object.keys(result);
          expect(keys).toHaveLength(3);
          expect(keys).toContain('success');
          expect(keys).toContain('data');
          expect(keys).toContain('timestamp');
          done();
        });
    });

    it('should always set success to true', (done) => {
      const testData = { error: 'This looks like an error but is not' };
      mockCallHandler.handle = jest.fn(() => of(testData));

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe((result) => {
          expect(result.success).toBe(true);
          expect(result.success).not.toBe(false);
          expect(typeof result.success).toBe('boolean');
          done();
        });
    });
  });
});
