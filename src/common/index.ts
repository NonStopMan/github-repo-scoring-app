// Filters
export { HttpExceptionFilter } from './filters/http-exception.filter';

// Interceptors
export { LoggingInterceptor } from './interceptors/logging.interceptor';
export { TransformInterceptor } from './interceptors/transform.interceptor';

// Pipes
export { CustomValidationPipe } from './pipes/validation.pipe';

// Decorators
export {
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from './decorators/api-response.decorator';

// Guards
export { RateLimitGuard } from './guards/rate-limit.guard';

// Middleware
export { RequestIdMiddleware } from './middleware/request-id.middleware';
export { CorsMiddleware } from './middleware/cors.middleware';
export const CACHE_KEYS = {
  REPOSITORIES: 'repositories',
  BASELINES: 'normalization:baselines',
  RATE_LIMIT: 'rate_limit',
} as const;

// ============================================================================
// FILE: src/common/constants/http-messages.ts
// Standard HTTP messages
// ============================================================================

export const HTTP_MESSAGES = {
  SUCCESS: 'Operation completed successfully',
  CREATED: 'Resource created successfully',
  UPDATED: 'Resource updated successfully',
  DELETED: 'Resource deleted successfully',
  NOT_FOUND: 'Resource not found',
  BAD_REQUEST: 'Invalid request parameters',
  UNAUTHORIZED: 'Authentication required',
  FORBIDDEN: 'Access forbidden',
  INTERNAL_ERROR: 'Internal server error',
  SERVICE_UNAVAILABLE: 'Service temporarily unavailable',
  RATE_LIMIT: 'Too many requests, please try again later',
} as const;
