/* eslint-disable @typescript-eslint/unbound-method */

import { LoggingInterceptor } from './logging.interceptor';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { Request, Response } from 'express';

describe('LoggingInterceptor', () => {
  let interceptor: LoggingInterceptor;
  let mockExecutionContext: ExecutionContext;
  let mockCallHandler: CallHandler;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    interceptor = new LoggingInterceptor();

    mockRequest = {
      method: 'GET',
      url: '/api/test',
      ip: '127.0.0.1',
      get: jest.fn((header: string) => {
        if (header === 'user-agent') return 'jest-test-agent';
        return undefined;
      }),
    };

    mockResponse = {
      statusCode: 200,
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

    mockCallHandler = {
      handle: jest.fn(() => of({ success: true })),
    };

    // Spy on logger methods
    jest.spyOn(interceptor['logger'], 'log').mockImplementation();
    jest.spyOn(interceptor['logger'], 'error').mockImplementation();
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('intercept - successful requests', () => {
    it('should log incoming request', (done) => {
      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe(() => {
          expect(interceptor['logger'].log).toHaveBeenCalledWith(
            expect.stringContaining('→ GET /api/test'),
          );
          expect(interceptor['logger'].log).toHaveBeenCalledWith(
            expect.stringContaining('127.0.0.1'),
          );
          expect(interceptor['logger'].log).toHaveBeenCalledWith(
            expect.stringContaining('jest-test-agent'),
          );
          done();
        });
    });

    it('should log successful response with status code', (done) => {
      mockResponse.statusCode = 200;

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe(() => {
          const logCalls = (interceptor['logger'].log as jest.Mock).mock.calls;
          const responseLog = logCalls.find((call) =>
            call[0].includes('← GET /api/test'),
          );

          expect(responseLog).toBeDefined();
          expect(responseLog[0]).toContain('200');
          expect(responseLog[0]).toMatch(/\d+ms/);
          done();
        });
    });

    it('should measure and log request duration', (done) => {
      // Mock Date.now to control timing
      let callCount = 0;
      const originalDateNow = Date.now;
      Date.now = jest.fn(() => {
        callCount++;
        if (callCount === 1) return 1000; // Start time
        return 1250; // End time (250ms later)
      });

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe(() => {
          const logCalls = (interceptor['logger'].log as jest.Mock).mock.calls;
          const responseLog = logCalls.find((call) =>
            call[0].includes('← GET /api/test'),
          );

          expect(responseLog[0]).toContain('250ms');

          Date.now = originalDateNow;
          done();
        });
    });

    it('should handle missing user-agent header', (done) => {
      mockRequest.get = jest.fn(() => undefined);

      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe(() => {
          expect(interceptor['logger'].log).toHaveBeenCalled();
          done();
        });
    });

    it('should log different HTTP methods', (done) => {
      const methods = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
      let completed = 0;

      methods.forEach((method) => {
        mockRequest.method = method;
        interceptor
          .intercept(mockExecutionContext, mockCallHandler)
          .subscribe(() => {
            expect(interceptor['logger'].log).toHaveBeenCalledWith(
              expect.stringContaining(`→ ${method}`),
            );
            completed++;
            if (completed === methods.length) {
              done();
            }
          });
      });
    });

    it('should log different status codes', (done) => {
      const statusCodes = [200, 201, 204, 301, 302];
      let completed = 0;

      statusCodes.forEach((code) => {
        mockResponse.statusCode = code;
        interceptor
          .intercept(mockExecutionContext, mockCallHandler)
          .subscribe(() => {
            const logCalls = (interceptor['logger'].log as jest.Mock).mock
              .calls;
            const responseLog = logCalls.find((call) =>
              call[0].includes(`${code}`),
            );
            expect(responseLog).toBeDefined();
            completed++;
            if (completed === statusCodes.length) {
              done();
            }
          });
        jest.clearAllMocks();
        jest.spyOn(interceptor['logger'], 'log').mockImplementation();
        jest.spyOn(interceptor['logger'], 'error').mockImplementation();
      });
    });
  });

  describe('intercept - error requests', () => {
    it('should log error response', (done) => {
      const error = new Error('Test error');
      mockCallHandler.handle = jest.fn(() => throwError(() => error));

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        error: () => {
          expect(interceptor['logger'].error).toHaveBeenCalledWith(
            expect.stringContaining('← GET /api/test ERROR'),
          );
          expect(interceptor['logger'].error).toHaveBeenCalledWith(
            expect.stringContaining('Test error'),
          );
          done();
        },
      });
    });

    it('should measure duration for error responses', (done) => {
      let callCount = 0;
      const originalDateNow = Date.now;
      Date.now = jest.fn(() => {
        callCount++;
        if (callCount === 1) return 1000;
        return 1500; // 500ms later
      });

      const error = new Error('Test error');
      mockCallHandler.handle = jest.fn(() => throwError(() => error));

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        error: () => {
          expect(interceptor['logger'].error).toHaveBeenCalledWith(
            expect.stringContaining('500ms'),
          );

          Date.now = originalDateNow;
          done();
        },
      });
    });

    it('should include error message in log', (done) => {
      const error = new Error('Database connection failed');
      mockCallHandler.handle = jest.fn(() => throwError(() => error));

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        error: () => {
          expect(interceptor['logger'].error).toHaveBeenCalledWith(
            expect.stringContaining('Database connection failed'),
          );
          done();
        },
      });
    });

    it('should handle errors without messages', (done) => {
      const error = new Error();
      mockCallHandler.handle = jest.fn(() => throwError(() => error));

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        error: () => {
          expect(interceptor['logger'].error).toHaveBeenCalled();
          done();
        },
      });
    });
  });

  describe('request details', () => {
    it('should log different URL paths', (done) => {
      const paths = [
        '/api/users',
        '/api/products/123',
        '/health',
        '/api/v1/repositories/score',
      ];

      let completed = 0;

      paths.forEach((path) => {
        mockRequest.url = path;
        interceptor
          .intercept(mockExecutionContext, mockCallHandler)
          .subscribe(() => {
            expect(interceptor['logger'].log).toHaveBeenCalledWith(
              expect.stringContaining(path),
            );
            completed++;
            if (completed === paths.length) {
              done();
            }
          });
        jest.clearAllMocks();
        jest.spyOn(interceptor['logger'], 'log').mockImplementation();
      });
    });

    it('should log different IP addresses', (done) => {
      const ips = ['127.0.0.1', '192.168.1.1', '10.0.0.1'];
      let completed = 0;

      ips.forEach((ip) => {
        mockRequest.ip = ip;
        interceptor
          .intercept(mockExecutionContext, mockCallHandler)
          .subscribe(() => {
            expect(interceptor['logger'].log).toHaveBeenCalledWith(
              expect.stringContaining(ip),
            );
            completed++;
            if (completed === ips.length) {
              done();
            }
          });
        jest.clearAllMocks();
        jest.spyOn(interceptor['logger'], 'log').mockImplementation();
      });
    });

    it('should log different user agents', (done) => {
      const userAgents = ['Mozilla/5.0', 'Chrome/91.0', 'PostmanRuntime/7.28'];
      let completed = 0;

      userAgents.forEach((ua) => {
        mockRequest.get = jest.fn(() => ua);
        interceptor
          .intercept(mockExecutionContext, mockCallHandler)
          .subscribe(() => {
            expect(interceptor['logger'].log).toHaveBeenCalledWith(
              expect.stringContaining(ua),
            );
            completed++;
            if (completed === userAgents.length) {
              done();
            }
          });
        jest.clearAllMocks();
        jest.spyOn(interceptor['logger'], 'log').mockImplementation();
      });
    });
  });

  describe('logging patterns', () => {
    it('should use arrow symbols for direction', (done) => {
      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe(() => {
          const logCalls = (interceptor['logger'].log as jest.Mock).mock.calls;
          expect(logCalls[0][0]).toContain('→'); // Incoming
          expect(logCalls[1][0]).toContain('←'); // Outgoing
          done();
        });
    });

    it('should log exactly twice for successful requests', (done) => {
      interceptor
        .intercept(mockExecutionContext, mockCallHandler)
        .subscribe(() => {
          expect(interceptor['logger'].log).toHaveBeenCalledTimes(2);
          done();
        });
    });

    it('should log once regular and once error for failed requests', (done) => {
      const error = new Error('Test error');
      mockCallHandler.handle = jest.fn(() => throwError(() => error));

      interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
        error: () => {
          expect(interceptor['logger'].log).toHaveBeenCalledTimes(1); // Incoming only
          expect(interceptor['logger'].error).toHaveBeenCalledTimes(1); // Error
          done();
        },
      });
    });
  });
});
