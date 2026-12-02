import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

// ─────────────────────────────────────────────────────────────────────────────
// Entitlement propagation tests — Problem A regression suite
//
// These tests prove the core bug fix: when reviewPayment falls back to the
// local store in dev mode, an Approved decision MUST also write paymentAccess
// to Firestore (users/{uid} and paymentAccounts/{uid}) so that the
// content-access-core API and the client auth context — which both read from
// Firestore directly — can see the entitlement.
// ─────────────────────────────────────────────────────────────────────────────
describe('reviewPayment — entitlement propagation (dev fallback)', () => {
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

  const PAYMENT_ID = 'pay-entitlement-test-01';
  const STUDENT_UID = 'student-entitlement-uid';

  // A seeded pending payment record matching what the local store returns.
  const seededPayment = {
    paymentId: PAYMENT_ID,
    userId: STUDENT_UID,
    status: 'Pending',
    methodId: 'method-1',
    amountPaidEtb: 100,
  };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    vi.clearAllMocks();

    // Seed the local payments store so findIndex succeeds inside the dev fallback.
    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([{ ...seededPayment }]);
    vi.spyOn(localStore, 'saveLocalPayments').mockImplementation(() => {});
    vi.spyOn(localStore, 'getLocalAccounts').mockReturnValue({});
    vi.spyOn(localStore, 'saveLocalAccounts').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.NODE_ENV = 'test';
    vi.restoreAllMocks();
  });

  it('writes paymentAccess to Firestore users/{uid} when Approved via dev fallback', async () => {
    // The transaction fails → dev fallback executes.
    // db IS available → the fix must call db.collection('users').doc(uid).set(...)
    const userSetMock = vi.fn().mockResolvedValue(undefined);
    const accountSetMock = vi.fn().mockResolvedValue(undefined);

    const collectionMock = vi.fn().mockImplementation((name: string) => ({
      doc: vi.fn().mockImplementation(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ ...seededPayment }),
        }),
        set: name === 'users' ? userSetMock : accountSetMock,
      })),
    }));

    const devDb = {
      collection: collectionMock,
      runTransaction: vi.fn().mockRejectedValue(new Error('Transaction failed')),
    };

    const result = await reviewPayment(devDb as any, mockAdmin, 'admin-uid', adminProfile, {
      paymentId: PAYMENT_ID,
      decision: 'Approved',
      reason: undefined,
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('Approved');

    // The fix: Firestore users/{uid} must have been updated with paymentAccess.
    expect(userSetMock).toHaveBeenCalledOnce();
    const [userPayload, userOptions] = userSetMock.mock.calls[0];
    expect(userPayload.paymentAccess?.lifetime).toBe(true);
    expect(userPayload.paymentAccess?.source).toBe('payment');
    expect(userOptions?.merge).toBe(true);

    // The fix: paymentAccounts/{uid} must also have been updated.
    expect(accountSetMock).toHaveBeenCalledOnce();
    const [accountPayload, accountOptions] = accountSetMock.mock.calls[0];
    expect(accountPayload.paymentAccess?.lifetime).toBe(true);
    expect(accountPayload.paymentStatus).toBe('Approved');
    expect(accountOptions?.merge).toBe(true);
  });

  it('does NOT write paymentAccess to Firestore when decision is Rejected', async () => {
    const userSetMock = vi.fn().mockResolvedValue(undefined);
    const accountSetMock = vi.fn().mockResolvedValue(undefined);

    const devDb = {
      collection: vi.fn().mockImplementation((name: string) => ({
        doc: vi.fn().mockImplementation(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ ...seededPayment }),
          }),
          set: name === 'users' ? userSetMock : accountSetMock,
        })),
      })),
      runTransaction: vi.fn().mockRejectedValue(new Error('Transaction failed')),
    };

    const result = await reviewPayment(devDb as any, mockAdmin, 'admin-uid', adminProfile, {
      paymentId: PAYMENT_ID,
      decision: 'Rejected',
      reason: 'Receipt unclear',
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('Rejected');

    // No lifetime access must be granted for rejected payments.
    expect(userSetMock).not.toHaveBeenCalled();
    expect(accountSetMock).not.toHaveBeenCalled();
  });

  it('succeeds locally even when Firestore write fails during dev fallback', async () => {
    // Firestore.set() throws — the fix must not propagate this error so the
    // approval still succeeds in the local store (non-fatal in dev).
    const devDb = {
      collection: vi.fn().mockImplementation(() => ({
        doc: vi.fn().mockImplementation(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ ...seededPayment }),
          }),
          set: vi.fn().mockRejectedValue(new Error('Firestore write error')),
        })),
      })),
      runTransaction: vi.fn().mockRejectedValue(new Error('Transaction failed')),
    };

    // Should NOT throw — Firestore write failure is non-fatal in dev.
    const result = await reviewPayment(devDb as any, mockAdmin, 'admin-uid', adminProfile, {
      paymentId: PAYMENT_ID,
      decision: 'Approved',
      reason: undefined,
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('Approved');
  });

  it('succeeds locally even when db is null during dev fallback (dev mode)', async () => {
    // With the fix, db=null in development now runs the local-store path
    // instead of throwing 503.  The local store mock (seeded in beforeEach)
    // has the pending payment, so the approval should succeed.
    // NODE_ENV is 'development' (set in beforeEach of this describe block).
    const result = await reviewPayment(null as any, mockAdmin, 'admin-uid', adminProfile, {
      paymentId: PAYMENT_ID,
      decision: 'Approved',
      reason: undefined,
    });
    expect(result.success).toBe(true);
    expect(result.status).toBe('Approved');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getMyPayment — Firestore sync regression suite (Problem A, part 2)
//
// When the local store holds lifetime: true but Firestore doesn't, getMyPayment
// must write paymentAccess to Firestore so that refreshProfile() (called from
// StudentPayment.tsx on the client) returns the updated profile and exam/notes
// pages unlock without a sign-out/sign-in cycle.
// ─────────────────────────────────────────────────────────────────────────────
describe('getMyPayment — Firestore sync from local store', () => {
  const UID = 'student-sync-uid';

  // Local store: approved with lifetime access.
  const localAccount = {
    paymentStatus: 'Approved',
    lastPaymentId: 'pay-sync-001',
    paymentAccess: { lifetime: true, source: 'payment', grantedAt: '2026-01-01T00:00:00.000Z', paymentId: 'pay-sync-001' },
  };

  const localPayment = {
    paymentId: 'pay-sync-001',
    userId: UID,
    status: 'Approved',
  };

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    vi.clearAllMocks();

    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalAccounts').mockReturnValue({ [UID]: { ...localAccount } });
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([{ ...localPayment }]);
    vi.spyOn(localStore, 'saveLocalPayments').mockImplementation(() => {});
    vi.spyOn(localStore, 'saveLocalAccounts').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.NODE_ENV = 'test';
    vi.restoreAllMocks();
  });

  it('syncs paymentAccess to Firestore when local store has lifetime but Firestore does not', async () => {
    const userSetMock = vi.fn().mockResolvedValue(undefined);

    // paymentAccounts reads always reject → triggers dev fallback.
    // users collection: first get (main block) rejects, second get (sync check) resolves with no lifetime.
    let usersGetCallCount = 0;
    const usersGetMock = vi.fn().mockImplementation(() => {
      usersGetCallCount++;
      if (usersGetCallCount === 1) return Promise.reject(new Error('users read error in main block'));
      return Promise.resolve({ exists: false, data: () => ({}) });
    });

    const devDb = {
      doc: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }), // settings
      }),
      collection: vi.fn().mockImplementation((name: string) => {
        if (name === 'paymentAccounts' || name === 'sandboxPaymentAccounts') {
          return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockRejectedValue(new Error('err')) }) };
        }
        if (name === 'users') {
          return { doc: vi.fn().mockReturnValue({ get: usersGetMock, set: userSetMock }) };
        }
        return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockRejectedValue(new Error('err')) }) };
      }),
    };

    const result = await getMyPayment(devDb as any, UID);

    expect(result.paymentAccess?.lifetime).toBe(true);

    // The sync must have written to users/{uid}.
    expect(userSetMock).toHaveBeenCalledOnce();
    const [userPayload, userOptions] = userSetMock.mock.calls[0];
    expect(userPayload.paymentAccess?.lifetime).toBe(true);
    expect(userOptions?.merge).toBe(true);
  });

  it('skips Firestore sync when users/{uid} already has lifetime: true', async () => {
    const userSetMock = vi.fn().mockResolvedValue(undefined);

    const settingsGetMock = vi.fn().mockResolvedValue({ exists: false, data: () => ({}) });

    const devDb = {
      doc: vi.fn().mockReturnValue({ get: settingsGetMock }),
      collection: vi.fn().mockImplementation((name: string) => ({
        doc: vi.fn().mockImplementation(() => ({
          // Main block throws → dev fallback.  Sync check finds lifetime already set.
          get: vi.fn()
            .mockRejectedValueOnce(new Error('Firestore read error'))
            .mockResolvedValueOnce({ exists: true, data: () => ({ paymentAccess: { lifetime: true } }) }),
          set: userSetMock,
        })),
      })),
    };

    const result = await getMyPayment(devDb as any, UID);

    expect(result.paymentAccess?.lifetime).toBe(true);
    // Firestore is already up to date — no unnecessary write.
    expect(userSetMock).not.toHaveBeenCalled();
  });

  it('returns lifetime: true even when the Firestore sync write fails', async () => {
    const settingsGetMock = vi.fn().mockResolvedValue({ exists: false, data: () => ({}) });

    const devDb = {
      doc: vi.fn().mockReturnValue({ get: settingsGetMock }),
      collection: vi.fn().mockImplementation(() => ({
        doc: vi.fn().mockImplementation(() => ({
          get: vi.fn()
            .mockRejectedValueOnce(new Error('Firestore read error'))
            .mockResolvedValueOnce({ exists: false, data: () => ({}) }),
          set: vi.fn().mockRejectedValue(new Error('Firestore write error')),
        })),
      })),
    };

    // Must not throw — sync failure is non-fatal.
    const result = await getMyPayment(devDb as any, UID);
    expect(result.paymentAccess?.lifetime).toBe(true);
  });

  it('returns lifetime: false for a student with no local account entry', async () => {
    // Override: no account for this UID.
    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalAccounts').mockReturnValue({});

    const docGetMock = vi.fn()
      .mockResolvedValueOnce({ exists: false, data: () => ({}) }); // settings doc

    const devDb = {
      doc: vi.fn().mockReturnValue({ get: docGetMock }),
      collection: vi.fn().mockImplementation(() => ({
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        }),
      })),
    };

    const result = await getMyPayment(devDb as any, UID);
    expect(result.paymentAccess?.lifetime).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// submitPayment — !db guard regression suite (Receipt upload fix)
//
// The !db guard in submitPayment was unconditional: it threw 503 in both
// production AND development when no Firebase Admin service account was
// configured.  This made receipt submission impossible in local dev without
// Firebase credentials.
//
// Fix: in production, still throw 503. In development with db=null, fall
// through to the local-store path so the payment can be recorded.
// ─────────────────────────────────────────────────────────────────────────────
describe('submitPayment — db=null guard (receipt upload fix)', () => {
  const mockAdmin = {
    firestore: {
      FieldValue: {
        serverTimestamp: () => new Date(),
        delete: () => ({}),
      },
    },
  } as any;

  const studentProfile = {
    email: 'student@test.com',
    fullName: 'Test Student',
    role: 'student',
  };

  const UID = 'student-submit-uid';

  // receiptPublicId must exactly equal RECEIPT_FOLDER + '/' + paymentId + '_' + UID
  // (ethiosmart/payment-receipts/paytest1234567890ab_student-submit-uid)
  // so that submitPayment's publicId check passes before the !db guard.
  const validBody = {
    paymentId: 'paytest1234567890ab',
    methodId: 'telebirr',
    receiptUrl: 'https://res.cloudinary.com/akf6jjjd/image/upload/v1/ethiosmart/payment-receipts/paytest1234567890ab_student-submit-uid.jpg',
    receiptPublicId: 'ethiosmart/payment-receipts/paytest1234567890ab_student-submit-uid',
    amountPaid: 500,
    discountCode: '',
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    // Mock the local store so submission writes succeed without real file I/O.
    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([]);
    vi.spyOn(localStore, 'saveLocalPayments').mockImplementation(() => {});
    vi.spyOn(localStore, 'getLocalAccounts').mockReturnValue({});
    vi.spyOn(localStore, 'saveLocalAccounts').mockImplementation(() => {});
    vi.spyOn(localStore, 'getLocalPaymentSettings').mockReturnValue({
      enabled: true,
      mode: 'production',
      priceEtb: 500,
      paymentMethods: [{ id: 'telebirr', name: 'Telebirr', enabled: true, accountName: '', accountNumber: '' }],
      discounts: { codes: [], selectedUsers: [], promotions: [] },
      freeAccess: { enabled: true, freeChaptersPerSubject: 1, freeExamAttempts: 1, freeNotesCount: 1, freeChapterIds: [], freeExamIds: [], freeNoteIds: [] },
      support: { inApp: true },
      instructions: '',
      currency: 'ETB',
    });

    // Mock verifyCloudinaryReceipt in payment-shared to skip real HTTP fetch.
    const paymentShared = await import('./payment-shared.js');
    vi.spyOn(paymentShared, 'verifyCloudinaryReceipt').mockResolvedValue({
      fingerprint: 'abc123fingerprint',
      contentType: 'image/jpeg',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('succeeds in development when db is null (no Firebase Admin configured)', async () => {
    process.env.NODE_ENV = 'development';

    const result = await submitPayment(
      null as any, mockAdmin, UID, studentProfile, validBody
    );

    expect(result.paymentId).toBe(validBody.paymentId);
    expect(result.status).toBe('Pending');

    // Local store must have been written.
    const localStore = await import('./local-store.js');
    expect(localStore.saveLocalPayments).toHaveBeenCalledOnce();
    expect(localStore.saveLocalAccounts).toHaveBeenCalledOnce();

    process.env.NODE_ENV = 'test';
  });

  it('throws 503 in production when db is null', async () => {
    process.env.NODE_ENV = 'production';

    try {
      await submitPayment(null as any, mockAdmin, UID, studentProfile, validBody);
      expect.fail('Should have thrown');
    } catch (thrown: any) {
      expect(thrown).toBeInstanceOf(ApiError);
      expect(thrown.status).toBe(503);
      expect(thrown.code).toBe('unavailable');
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// reviewPayment — db=null guard regression suite (admin approval fix)
//
// The !db guard in reviewPayment was unconditional: it threw 503 in both
// production AND development when no Firebase Admin service account was
// configured.  This made admin payment approval impossible in local dev.
//
// Fix: in production, still throw 503. In development with db=null, run
// the approval directly against the local JSON store.
// ─────────────────────────────────────────────────────────────────────────────
describe('reviewPayment — db=null guard (admin approval fix)', () => {
  const mockAdmin = {
    firestore: {
      FieldValue: {
        serverTimestamp: () => new Date(),
        delete: () => ({}),
      },
    },
  } as any;

  const adminProfile = {
    email: 'admin@test.com',
    role: 'admin',
    permissions: { managePayments: true },
    fullName: 'Test Admin',
  };

  const PAYMENT_ID = 'review-guard-pay-001';
  const STUDENT_UID = 'student-review-uid';

  const pendingPayment = {
    paymentId: PAYMENT_ID,
    userId: STUDENT_UID,
    status: 'Pending',
    methodId: 'telebirr',
    amountPaidEtb: 500,
    submittedAt: new Date().toISOString(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([{ ...pendingPayment }]);
    vi.spyOn(localStore, 'saveLocalPayments').mockImplementation(() => {});
    vi.spyOn(localStore, 'getLocalAccounts').mockReturnValue({});
    vi.spyOn(localStore, 'saveLocalAccounts').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.NODE_ENV = 'test';
  });

  it('approves a payment in development when db is null', async () => {
    process.env.NODE_ENV = 'development';

    const result = await reviewPayment(null as any, mockAdmin, 'admin-uid', adminProfile, {
      paymentId: PAYMENT_ID,
      decision: 'Approved',
      reason: undefined,
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('Approved');

    const localStore = await import('./local-store.js');

    // Payment record must be updated.
    expect(localStore.saveLocalPayments).toHaveBeenCalledOnce();
    const [savedPayments] = (localStore.saveLocalPayments as any).mock.calls[0];
    const saved = savedPayments.find((p: any) => p.paymentId === PAYMENT_ID);
    expect(saved.status).toBe('Approved');
    expect(saved.reviewedBy).toBe('admin-uid');
    expect(saved.reviewerName).toBe('Test Admin');
    expect(saved.rejectionReason).toBeNull();

    // Account must be updated with lifetime access.
    expect(localStore.saveLocalAccounts).toHaveBeenCalledOnce();
    const [savedAccounts] = (localStore.saveLocalAccounts as any).mock.calls[0];
    const account = savedAccounts[STUDENT_UID];
    expect(account.paymentStatus).toBe('Approved');
    expect(account.lastPaymentId).toBe(PAYMENT_ID);
    expect(account.pendingPaymentId).toBeNull();
    expect(account.paymentAccess?.lifetime).toBe(true);
    expect(account.paymentAccess?.source).toBe('payment');
    expect(account.paymentAccess?.paymentId).toBe(PAYMENT_ID);
    expect(typeof account.paymentAccess?.grantedAt).toBe('string');
  });

  it('rejects a payment in development when db is null', async () => {
    process.env.NODE_ENV = 'development';

    const result = await reviewPayment(null as any, mockAdmin, 'admin-uid', adminProfile, {
      paymentId: PAYMENT_ID,
      decision: 'Rejected',
      reason: 'Receipt is blurry.',
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('Rejected');

    const localStore = await import('./local-store.js');
    const [savedPayments] = (localStore.saveLocalPayments as any).mock.calls[0];
    const saved = savedPayments.find((p: any) => p.paymentId === PAYMENT_ID);
    expect(saved.status).toBe('Rejected');
    expect(saved.rejectionReason).toBe('Receipt is blurry.');

    const [savedAccounts] = (localStore.saveLocalAccounts as any).mock.calls[0];
    const account = savedAccounts[STUDENT_UID];
    expect(account.paymentStatus).toBe('Rejected');
    // No lifetime access granted on rejection.
    expect(account.paymentAccess).toBeUndefined();
  });

  it('throws 503 in production when db is null', async () => {
    process.env.NODE_ENV = 'production';

    try {
      await reviewPayment(null as any, mockAdmin, 'admin-uid', adminProfile, {
        paymentId: PAYMENT_ID,
        decision: 'Approved',
        reason: undefined,
      });
      expect.fail('Should have thrown');
    } catch (thrown: any) {
      expect(thrown).toBeInstanceOf(ApiError);
      expect(thrown.status).toBe(503);
      expect(thrown.code).toBe('unavailable');
    }

    // Local store must NOT be touched in production.
    const localStore = await import('./local-store.js');
    expect(localStore.saveLocalPayments).not.toHaveBeenCalled();
    expect(localStore.saveLocalAccounts).not.toHaveBeenCalled();
  });

  it('throws 404 when payment ID is not found in local store', async () => {
    process.env.NODE_ENV = 'development';

    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([]); // empty store

    try {
      await reviewPayment(null as any, mockAdmin, 'admin-uid', adminProfile, {
        paymentId: 'nonexistent-payment-id',
        decision: 'Approved',
        reason: undefined,
      });
      expect.fail('Should have thrown');
    } catch (thrown: any) {
      expect(thrown).toBeInstanceOf(ApiError);
      expect(thrown.status).toBe(404);
      expect(thrown.code).toBe('not-found');
    }
  });

  it('throws 412 when the payment is already approved (not Pending)', async () => {
    process.env.NODE_ENV = 'development';

    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([
      { ...pendingPayment, status: 'Approved' },
    ]);

    try {
      await reviewPayment(null as any, mockAdmin, 'admin-uid', adminProfile, {
        paymentId: PAYMENT_ID,
        decision: 'Approved',
        reason: undefined,
      });
      expect.fail('Should have thrown');
    } catch (thrown: any) {
      expect(thrown).toBeInstanceOf(ApiError);
      expect(thrown.status).toBe(412);
      expect(thrown.code).toBe('failed-precondition');
    }
  });
});
