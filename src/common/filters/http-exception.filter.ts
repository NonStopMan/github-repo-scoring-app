import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

export interface ErrorResponse {
  statusCode: number;
  timestamp: string;
  path: string;
  method: string;
  message: string | string[];
  error?: string;
  stack?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const errorResponse = this.buildErrorResponse(exception, status, request);

    // Log error details
    this.logError(exception, request, status);

    response.status(status).json(errorResponse);
  }

  /**
   * Build standardized error response
   */
  private buildErrorResponse(
    exception: unknown,
    status: number,
    request: Request,
  ): ErrorResponse {
    const timestamp = new Date().toISOString();
    const path = request.url;
    const method = request.method;

    let message: string | string[] = 'Internal server error';
    let error: string | undefined;
    let stack: string | undefined;
    let additionalInfo: any;

    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object') {
        const response = exceptionResponse as any;
        message = response.message || message;
        error = response.error;
        additionalInfo = response.errors;
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      error = exception.name;

      // Include stack trace in development
      if (process.env.NODE_ENV === 'development') {
        stack = exception.stack;
      }
    }

    const errorResponse: ErrorResponse = {
      statusCode: status,
      timestamp,
      path,
      method,
      message,
    };

    if (error) {
      errorResponse.error = error;
    }
    if (additionalInfo) {
      (errorResponse as any).details = additionalInfo;
    }

    if (stack) {
      errorResponse.stack = stack;
    }

    return errorResponse;
  }

  /**
   * Log error with appropriate level
   */
  private logError(exception: unknown, request: Request, status: number) {
    const message =
      exception instanceof Error ? exception.message : 'Unknown error';
    const stack = exception instanceof Error ? exception.stack : '';

    const logContext = {
      method: request.method,
      path: request.url,
      statusCode: status,
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    };

    if (status >= 500) {
      this.logger.error(
        `${message}\n${JSON.stringify(logContext, null, 2)}`,
        stack,
      );
    } else if (status >= 400) {
      this.logger.warn(`${message}\n${JSON.stringify(logContext, null, 2)}`);
    } else {
      this.logger.log(`${message}\n${JSON.stringify(logContext, null, 2)}`);
    }
  }
}
