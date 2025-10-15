import { CustomValidationPipe } from './validation.pipe';
import { BadRequestException, ArgumentMetadata } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

jest.mock('class-validator');
jest.mock('class-transformer');

// Test DTO classes (simple classes without decorators for testing)
class TestDto {
  name: string;
  age: number;
  email: string;
}

class SimpleDto {
  value: string;
}

describe('CustomValidationPipe', () => {
  let pipe: CustomValidationPipe;

  beforeEach(() => {
    pipe = new CustomValidationPipe();
    jest.clearAllMocks();

    // Spy on logger
    jest.spyOn(pipe['logger'], 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('transform - valid data', () => {
    it('should return transformed object for valid data', async () => {
      const value = { name: 'John', age: 30, email: 'john@example.com' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const transformedObject = new TestDto();
      Object.assign(transformedObject, value);

      (plainToInstance as jest.Mock).mockReturnValue(transformedObject);
      (validate as jest.Mock).mockResolvedValue([]);

      const result = await pipe.transform(value, metadata);

      expect(plainToInstance).toHaveBeenCalledWith(TestDto, value);
      expect(validate).toHaveBeenCalledWith(transformedObject);
      expect(result).toBe(transformedObject);
    });

    it('should handle empty validation errors', async () => {
      const value = { value: 'test' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: SimpleDto,
        data: '',
      };

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue([]);

      const result = await pipe.transform(value, metadata);

      expect(result).toBeDefined();
      expect(validate).toHaveBeenCalled();
    });
  });

  describe('transform - invalid data', () => {
    it('should throw BadRequestException for validation errors', async () => {
      const value = { name: 123, age: 'invalid', email: 'notanemail' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: {
            isString: 'name must be a string',
          },
        },
        {
          property: 'age',
          constraints: {
            isNumber: 'age must be a number',
          },
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      await expect(pipe.transform(value, metadata)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should format validation errors correctly', async () => {
      const value = { name: 123 };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: {
            isString: 'name must be a string',
            minLength: 'name must be at least 2 characters',
          },
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      try {
        await pipe.transform(value, metadata);
        fail('Should have thrown an exception');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        const response = (error as BadRequestException).getResponse() as any;
        expect(response.message).toBe('Validation failed');
        expect(response.errors).toHaveProperty('name');
        expect(response.errors.name).toContain('name must be a string');
        expect(response.errors.name).toContain(
          'name must be at least 2 characters',
        );
      }
    });

    it('should log validation failures', async () => {
      const value = { name: 123 };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: { isString: 'name must be a string' },
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      try {
        await pipe.transform(value, metadata);
      } catch (error) {
        expect(pipe['logger'].warn).toHaveBeenCalledWith(
          expect.stringContaining('Validation failed'),
        );
      }
    });

    it('should handle errors without constraints', async () => {
      const value = { name: 'test' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: null,
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      try {
        await pipe.transform(value, metadata);
      } catch (error) {
        const response = (error as BadRequestException).getResponse() as any;
        expect(response.errors.name).toEqual(['Validation failed']);
      }
    });
  });

  describe('transform - bypass validation', () => {
    it('should bypass validation for missing metatype', async () => {
      const value = { test: 'data' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: undefined,
        data: '',
      };

      const result = await pipe.transform(value, metadata);

      expect(result).toBe(value);
      expect(plainToInstance).not.toHaveBeenCalled();
      expect(validate).not.toHaveBeenCalled();
    });

    it('should bypass validation for String type', async () => {
      const value = 'test string';
      const metadata: ArgumentMetadata = {
        type: 'param',
        metatype: String,
        data: '',
      };

      const result = await pipe.transform(value, metadata);

      expect(result).toBe(value);
      expect(validate).not.toHaveBeenCalled();
    });

    it('should bypass validation for Number type', async () => {
      const value = 42;
      const metadata: ArgumentMetadata = {
        type: 'param',
        metatype: Number,
        data: '',
      };

      const result = await pipe.transform(value, metadata);

      expect(result).toBe(value);
      expect(validate).not.toHaveBeenCalled();
    });

    it('should bypass validation for Boolean type', async () => {
      const value = true;
      const metadata: ArgumentMetadata = {
        type: 'param',
        metatype: Boolean,
        data: '',
      };

      const result = await pipe.transform(value, metadata);

      expect(result).toBe(value);
      expect(validate).not.toHaveBeenCalled();
    });

    it('should bypass validation for Array type', async () => {
      const value = [1, 2, 3];
      const metadata: ArgumentMetadata = {
        type: 'param',
        metatype: Array,
        data: '',
      };

      const result = await pipe.transform(value, metadata);

      expect(result).toBe(value);
      expect(validate).not.toHaveBeenCalled();
    });

    it('should bypass validation for Object type', async () => {
      const value = { key: 'value' };
      const metadata: ArgumentMetadata = {
        type: 'param',
        metatype: Object,
        data: '',
      };

      const result = await pipe.transform(value, metadata);

      expect(result).toBe(value);
      expect(validate).not.toHaveBeenCalled();
    });
  });

  describe('toValidate', () => {
    it('should validate custom classes', async () => {
      const value = { name: 'test' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue([]);

      await pipe.transform(value, metadata);

      expect(validate).toHaveBeenCalled();
    });
  });

  describe('formatErrors', () => {
    it('should format multiple errors for single property', async () => {
      const value = { name: '' };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: {
            isNotEmpty: 'name should not be empty',
            minLength: 'name must be at least 2 characters',
            maxLength: 'name must be at most 50 characters',
          },
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      try {
        await pipe.transform(value, metadata);
      } catch (error) {
        const response = (error as BadRequestException).getResponse() as any;
        expect(response.errors.name).toHaveLength(3);
      }
    });

    it('should format errors for multiple properties', async () => {
      const value = { name: '', age: -5 };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: { isNotEmpty: 'name should not be empty' },
        },
        {
          property: 'age',
          constraints: { min: 'age must not be less than 0' },
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      try {
        await pipe.transform(value, metadata);
      } catch (error) {
        const response = (error as BadRequestException).getResponse() as any;
        expect(response.errors).toHaveProperty('name');
        expect(response.errors).toHaveProperty('age');
        expect(response.errors.name).toContain('name should not be empty');
        expect(response.errors.age).toContain('age must not be less than 0');
      }
    });
  });

  describe('integration scenarios', () => {
    it('should transform and validate complex DTO', async () => {
      class ComplexDto {
        username: string;
        email: string;
        age: number;
      }

      const value = {
        username: 'johndoe',
        email: 'john@example.com',
        age: 25,
      };

      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: ComplexDto,
        data: '',
      };

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue([]);

      const result = await pipe.transform(value, metadata);

      expect(result).toBeDefined();
      expect(plainToInstance).toHaveBeenCalled();
      expect(validate).toHaveBeenCalled();
    });

    it('should handle nested validation errors', async () => {
      const value = { name: '', age: 200 };
      const metadata: ArgumentMetadata = {
        type: 'body',
        metatype: TestDto,
        data: '',
      };

      const validationErrors = [
        {
          property: 'name',
          constraints: { isNotEmpty: 'name should not be empty' },
        },
        {
          property: 'age',
          constraints: { max: 'age must not be greater than 100' },
        },
      ];

      (plainToInstance as jest.Mock).mockReturnValue(value);
      (validate as jest.Mock).mockResolvedValue(validationErrors);

      try {
        await pipe.transform(value, metadata);
        fail('Should have thrown an exception');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        const response = (error as BadRequestException).getResponse() as any;
        expect(Object.keys(response.errors)).toHaveLength(2);
      }
    });
  });
});
