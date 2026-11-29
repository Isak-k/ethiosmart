import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { admin as AdminNS } from './firebase-admin.js';
import {
  getPaymentSettings,
  quotePaymentDiscount,
  submitPayment,
  getMyPayment,
  getPaymentAdminData,
  reviewPayment,
  savePaymentSettings,
  grantLifetimePaymentAccess,
} from './payments-core.js';
import { ApiError } from './payment-shared.js';

describe('Payment Core Error Handling (catch variable shadow fix)', () => {
  let mockDb: any;
  let mockAdmin: typeof AdminNS;
  let uid: string;
  let profile: any;

  beforeEach(() => {
    uid = 'test-user-123';
    profile = {
      email: 'student@test.com',
      fullName: 'Test Student',
      role: 'student',
    };

    mockAdmin = {
      firestore: {
        FieldValue: {
          serverTimestamp: () => new Date(),
          delete: () => ({ _type: 'FieldValue', _methodName: 'delete' }),
        },
      },
    } as any;

    // Mock db as null to trigger the production Firestore-only check
    mockDb = null;

    // Set production mode for most tests
    process.env.NODE_ENV = 'production';
  });

  describe('getPaymentSettings', () => {
    it('should throw 503 error (not TypeError) when Firestore fails in production', async () => {
      // Create a mock db where doc() returns a reference, and get() throws an error
      const getMock = vi.fn().mockRejectedValue(new Error('Firestore connection failed'));
      const docMock = vi.fn().mockReturnValue({ get: getMock });
      const errorDb = {
        doc: docMock,
      };

      try {
        await getPaymentSettings(errorDb as any);
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        // Should be an ApiError with 503 status, not a TypeError from err() being shadowed
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.code).toBe('unavailable');
        expect(thrown.status).toBe(503);
        expect(thrown.message).toContain('Payment system is temporarily unavailable');
        
        // Verify that get() was actually called
        expect(getMock).toHaveBeenCalled();
      }
    });

    it('should not call err() on the caught error object', async () => {
      // doc() returns a reference; get() throws the error
      const getMock = vi.fn().mockRejectedValue(new Error('DB error'));
      const docMock = vi.fn().mockReturnValue({ get: getMock });
      const errorDb = {
        doc: docMock,
      };

      try {
        await getPaymentSettings(errorDb as any);
      } catch (thrown: any) {
        // If err() was shadowed and called on the Error object, we'd get:
        // "thrown.err is not a function" or a TypeError
        // Instead, we should get a proper ApiError
        expect(typeof thrown).toBe('object');
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
        
        // Verify that get() was actually called
        expect(getMock).toHaveBeenCalled();
      }
    });
  });

  describe('quotePaymentDiscount', () => {
    it('should throw 503 error when Firestore fails reading settings', async () => {
      // doc() returns a reference; get() throws the error
      const getMock = vi.fn().mockRejectedValue(new Error('Firestore unavailable'));
      const docMock = vi.fn().mockReturnValue({ get: getMock });
      const errorDb = {
        doc: docMock,
      };

      try {
        await quotePaymentDiscount(errorDb as any, uid, profile, { discountCode: 'TEST' });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
        
        // Verify that get() was actually called
        expect(getMock).toHaveBeenCalled();
      }
    });

    it('should throw proper error when discount calculation fails', async () => {
      const settingsDb = {
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({
              enabled: true,
              priceEtb: 100,
              discounts: { codes: [] },
            }),
          }),
        }),
      };

      try {
        // Pass invalid discount code format - should throw invalid-argument error
        await quotePaymentDiscount(settingsDb as any, uid, profile, { discountCode: 'INVALID@@@' });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        // Should get a proper ApiError, not a TypeError from shadowed err()
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.code).toBe('invalid-argument');
      }
    });
  });

  describe('getMyPayment', () => {
    it('should throw 503 when Firestore fails reading settings in production', async () => {
      // doc() returns a reference; get() throws the error
      const getMock = vi.fn().mockRejectedValue(new Error('Firestore offline'));
      const docMock = vi.fn().mockReturnValue({ get: getMock });
      const failingDb = {
        doc: docMock,
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockRejectedValue(new Error('Firestore offline')),
          }),
        }),
      };

      try {
        await getMyPayment(failingDb as any, uid);
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
        
        // Verify that doc().get() was actually called
        expect(docMock).toHaveBeenCalled();
        expect(getMock).toHaveBeenCalled();
      }
    });
  });

  describe('getPaymentAdminData', () => {
    const adminProfile = {
      email: 'admin@test.com',
      role: 'admin',
      permissions: { managePayments: true },
    };

    it('should throw 503 when Firestore fails in production', async () => {
      // doc() returns a reference; get() throws the error
      const getMock = vi.fn().mockRejectedValue(new Error('Firestore offline'));
      const docMock = vi.fn().mockReturnValue({ get: getMock });
      
      const failingDb = {
        doc: docMock,
        collection: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({
              get: vi.fn().mockRejectedValue(new Error('Firestore offline')),
            }),
          }),
        }),
      };

      try {
        await getPaymentAdminData(failingDb as any, adminProfile, { limit: 10 });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
        
        // Verify that doc().get() was actually called
        expect(docMock).toHaveBeenCalled();
        expect(getMock).toHaveBeenCalled();
      }
    });
  });

  describe('reviewPayment', () => {
    const adminProfile = {
      email: 'admin@test.com',
      role: 'admin',
      permissions: { managePayments: true },
      fullName: 'Admin User',
    };

    it('should throw 503 when db is null in production', async () => {
      try {
        await reviewPayment(null as any, mockAdmin, uid, adminProfile, {
          paymentId: 'payment-123456789012',
          decision: 'Approved',
          reason: undefined,
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
      }
    });

    it('should throw proper ApiError when transaction fails in production', async () => {
      const failingDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ exists: false }),
          }),
        }),
        runTransaction: vi.fn().mockRejectedValue(new Error('Transaction failed')),
      };

      try {
        await reviewPayment(failingDb as any, mockAdmin, uid, adminProfile, {
          paymentId: 'payment-123456789012',
          decision: 'Approved',
          reason: undefined,
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        // Should get 503 ApiError, not TypeError from shadowed err()
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
      }
    });
  });

  describe('savePaymentSettings', () => {
    const adminProfile = {
      email: 'isak@gmail.com',
      role: 'superadmin',
      fullName: 'Admin User',
    };

    it('should throw 503 when db is null in production', async () => {
      try {
        await savePaymentSettings(null as any, mockAdmin, uid, adminProfile, {
          priceEtb: 100,
          paymentMethods: [],
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
      }
    });

    it('should throw 503 when Firestore read fails in production', async () => {
      const failingDb = {
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockRejectedValue(new Error('Firestore offline')),
          set: vi.fn().mockResolvedValue(undefined),
        }),
      };

      try {
        await savePaymentSettings(failingDb as any, mockAdmin, uid, adminProfile, {
          priceEtb: 100,
          paymentMethods: [],
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
      }
    });

    it('should throw 503 when Firestore write fails in production', async () => {
      const failingDb = {
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ priceEtb: 100 }),
          }),
          set: vi.fn().mockRejectedValue(new Error('Firestore write failed')),
        }),
      };

      try {
        await savePaymentSettings(failingDb as any, mockAdmin, uid, adminProfile, {
          priceEtb: 100,
          paymentMethods: [],
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        // In production, write failure should return 503 ApiError, not TypeError
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
      }
    });
  });

  describe('grantLifetimePaymentAccess', () => {
    const adminProfile = {
      email: 'isak@gmail.com',
      role: 'superadmin',
      fullName: 'Admin User',
    };

    it('should throw 503 when db is null in production', async () => {
      try {
        await grantLifetimePaymentAccess(null as any, mockAdmin, uid, adminProfile, {
          userId: 'target-user-123',
          reason: 'Test grant',
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
        expect(thrown.code).toBe('unavailable');
      }
    });

    it('should throw proper ApiError when transaction fails in production', async () => {
      const failingDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => ({ paymentAccess: { lifetime: false } }),
            }),
          }),
        }),
        runTransaction: vi.fn().mockRejectedValue(new Error('Transaction failed')),
      };

      try {
        await grantLifetimePaymentAccess(failingDb as any, mockAdmin, uid, adminProfile, {
          userId: 'target-user-123',
          reason: 'Test grant',
        });
        expect.fail('Should have thrown an error');
      } catch (thrown: any) {
        // Should get 503 ApiError, not TypeError from shadowed err()
        expect(thrown).toBeInstanceOf(ApiError);
        expect(thrown.status).toBe(503);
      }
    });
  });

  describe('Development mode fallback (non-production)', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'development';
    });

    it('getPaymentSettings should return default settings on Firestore failure in dev', async () => {
      // doc() returns a reference; get() throws the error
      const getMock = vi.fn().mockRejectedValue(new Error('Firestore offline'));
      const docMock = vi.fn().mockReturnValue({ get: getMock });
      const failingDb = {
        doc: docMock,
      };

      // Should not throw in dev mode, should fall back to local settings
      const result = await getPaymentSettings(failingDb as any);
      expect(result).toHaveProperty('enabled');
      expect(result).toHaveProperty('mode');
      expect(result).toHaveProperty('currency', 'ETB');
      
      // Verify that doc().get() was actually called
      expect(docMock).toHaveBeenCalled();
      expect(getMock).toHaveBeenCalled();
    });

    it('getMyPayment should return default on Firestore failure in dev', async () => {
      // doc() returns a reference; get() throws the error
      const settingsGetMock = vi.fn().mockRejectedValue(new Error('Firestore offline'));
      const settingsDocMock = vi.fn().mockReturnValue({ get: settingsGetMock });
      
      const failingDb = {
        doc: settingsDocMock,
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockRejectedValue(new Error('Firestore offline')),
          }),
        }),
      };

      // Should not throw in dev mode, should fall back to local store
      const result = await getMyPayment(failingDb as any, 'test-user');
      expect(result).toHaveProperty('paymentAccess');
      expect(result).toHaveProperty('paymentStatus');
      
      // Verify that settings doc().get() was actually called
      expect(settingsDocMock).toHaveBeenCalled();
      expect(settingsGetMock).toHaveBeenCalled();
    });

    it('reviewPayment should use local store fallback on transaction failure in dev', async () => {
      const devDb = {
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => ({
                paymentId: 'payment-123456789012',
                userId: 'student-123',
                status: 'Pending',
              }),
            }),
          }),
        }),
        runTransaction: vi.fn().mockRejectedValue(new Error('Transaction failed')),
      };

      const adminProfile = {
        email: 'admin@test.com',
        role: 'admin',
        permissions: { managePayments: true },
        fullName: 'Admin User',
      };

      const mockAdmin = {
        firestore: {
          FieldValue: {
            serverTimestamp: () => new Date(),
            delete: () => ({}),
          },
        },
      } as any;

      const result = await reviewPayment(devDb as any, mockAdmin, 'admin-123', adminProfile, {
        paymentId: 'payment-123456789012',
        decision: 'Approved',
        reason: undefined,
      });

      // In dev mode, should return success even though Firestore transaction failed
      expect(result.success).toBe(true);
      expect(result.status).toBe('Approved');
    });
  });
});
