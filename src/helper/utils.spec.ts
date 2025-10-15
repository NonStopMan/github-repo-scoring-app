import { normalize, zscore, daysSince, log10 } from './utils';

describe('Utils', () => {
  describe('normalize', () => {
    it('should normalize values between 0 and 1', () => {
      const values = [10, 20, 30, 40, 50];
      const result = normalize(values);

      expect(result[0]).toBe(0); // min
      expect(result[4]).toBe(1); // max
      expect(result[2]).toBe(0.5); // middle
      expect(result.every((v) => v >= 0 && v <= 1)).toBe(true);
    });

    it('should return 0.5 for all identical values', () => {
      const values = [5, 5, 5, 5];
      const result = normalize(values);

      expect(result.every((v) => v === 0.5)).toBe(true);
    });

    it('should handle negative values', () => {
      const values = [-10, 0, 10];
      const result = normalize(values);

      expect(result[0]).toBe(0);
      expect(result[1]).toBe(0.5);
      expect(result[2]).toBe(1);
    });

    it('should handle single value', () => {
      const values = [42];
      const result = normalize(values);

      expect(result[0]).toBe(0.5);
    });

    it('should handle two values', () => {
      const values = [10, 20];
      const result = normalize(values);

      expect(result[0]).toBe(0);
      expect(result[1]).toBe(1);
    });

    it('should normalize decimal values', () => {
      const values = [1.5, 2.5, 3.5, 4.5];
      const result = normalize(values);

      expect(result[0]).toBe(0);
      expect(result[1]).toBeCloseTo(0.333, 2);
      expect(result[2]).toBeCloseTo(0.666, 2);
      expect(result[3]).toBe(1);
    });
  });

  describe('zscore', () => {
    it('should calculate z-scores correctly', () => {
      const values = [10, 20, 30, 40, 50];
      const result = zscore(values);

      // Mean is 30, std is ~14.14
      expect(result[0]).toBeCloseTo(-1.414, 2); // (10-30)/14.14
      expect(result[2]).toBeCloseTo(0, 2); // (30-30)/14.14 = 0
      expect(result[4]).toBeCloseTo(1.414, 2); // (50-30)/14.14
    });

    it('should return 0 for all identical values', () => {
      const values = [5, 5, 5, 5];
      const result = zscore(values);

      expect(result.every((v) => v === 0)).toBe(true);
    });

    it('should handle negative values', () => {
      const values = [-10, 0, 10];
      const result = zscore(values);

      expect(result[0]).toBeCloseTo(-1.225, 2);
      expect(result[1]).toBeCloseTo(0, 2);
      expect(result[2]).toBeCloseTo(1.225, 2);
    });

    it('should handle single value', () => {
      const values = [42];
      const result = zscore(values);

      expect(result[0]).toBe(0);
    });

    it('should calculate correct mean and standard deviation', () => {
      const values = [2, 4, 6, 8];
      const result = zscore(values);

      // Mean = 5, Std = 2.236
      expect(result[0]).toBeCloseTo(-1.342, 2); // (2-5)/2.236
      expect(result[3]).toBeCloseTo(1.342, 2); // (8-5)/2.236
    });
  });

  describe('daysSince', () => {
    beforeAll(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-10-15T12:00:00Z'));
    });

    afterAll(() => {
      jest.useRealTimers();
    });

    it('should calculate days since a past date', () => {
      const result = daysSince('2024-10-10T12:00:00Z');

      expect(result).toBe(5);
    });

    it('should return 0 for today', () => {
      const result = daysSince('2024-10-15T12:00:00Z');

      expect(result).toBe(0);
    });

    it('should handle dates from different months', () => {
      const result = daysSince('2024-09-15T12:00:00Z');

      expect(result).toBe(30);
    });

    it('should handle dates from different years', () => {
      const result = daysSince('2023-10-15T12:00:00Z');

      expect(result).toBe(366); // 2024 is a leap year
    });

    it('should handle partial days', () => {
      const result = daysSince('2024-10-14T18:00:00Z');

      expect(result).toBe(0); // 18 hours is 0 full days
    });

    it('should handle ISO date strings', () => {
      const result = daysSince('2024-10-01T00:00:00.000Z');

      expect(result).toBe(14);
    });

    it('should floor the result to whole days', () => {
      const result = daysSince('2024-10-14T13:00:00Z');

      expect(result).toBe(0); // 23 hours is floored to 0 days
    });
  });

  describe('log10', () => {
    it('should calculate log10 of value + 1', () => {
      expect(log10(0)).toBe(0); // log10(0 + 1) = log10(1) = 0
      expect(log10(9)).toBeCloseTo(1, 5); // log10(10) = 1
      expect(log10(99)).toBeCloseTo(2, 5); // log10(100) = 2
      expect(log10(999)).toBeCloseTo(3, 5); // log10(1000) = 3
    });

    it('should handle small numbers', () => {
      expect(log10(1)).toBeCloseTo(0.301, 3); // log10(2)
      expect(log10(4)).toBeCloseTo(0.699, 3); // log10(5)
    });

    it('should handle large numbers', () => {
      expect(log10(9999)).toBeCloseTo(4, 5); // log10(10000) = 4
      expect(log10(99999)).toBeCloseTo(5, 5); // log10(100000) = 5
    });

    it('should always add 1 to prevent log(0)', () => {
      const result = log10(0);

      expect(result).toBe(0);
      expect(isNaN(result)).toBe(false);
    });

    it('should handle decimal values', () => {
      expect(log10(0.5)).toBeCloseTo(0.176, 3); // log10(1.5)
      expect(log10(2.5)).toBeCloseTo(0.544, 3); // log10(3.5)
    });

    it('should be monotonically increasing', () => {
      const values = [0, 10, 100, 1000, 10000];
      const results = values.map(log10);

      for (let i = 1; i < results.length; i++) {
        expect(results[i]).toBeGreaterThan(results[i - 1]);
      }
    });
  });

  describe('edge cases', () => {
    it('normalize should handle empty array', () => {
      const result = normalize([]);
      expect(result).toEqual([]);
    });

    it('zscore should handle empty array', () => {
      const result = zscore([]);
      expect(result).toEqual([]);
    });

    it('log10 should handle negative numbers', () => {
      // Note: log10 adds 1, so log10(-1) = log10(0) which is -Infinity
      const result = log10(-1);
      expect(result).toBe(-Infinity);
    });

    it('log10 should handle very large numbers', () => {
      const result = log10(Number.MAX_SAFE_INTEGER);
      expect(result).toBeGreaterThan(0);
      expect(isFinite(result)).toBe(true);
    });
  });
});
