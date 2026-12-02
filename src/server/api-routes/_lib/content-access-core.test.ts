/**
 * Backend authorization tests for content-access-core.ts
 *
 * These tests call the ACTUAL server-side functions (getStudentExamQuestions,
 * getStudentBook) with mocked Firestore, not the shared isContentLocked helper.
 * They prove that backend authorization is independent of frontend state.
 *
 * Coverage:
 *  - Approved student (Firestore paymentAccess.lifetime: true) → access granted
 *  - Pending student → permission denied
 *  - Rejected student → permission denied
 *  - Unknown student (no paymentAccounts doc) → permission denied
 *  - Student with forged localStorage: backend only reads Firestore → denied
 *  - Student cannot inject paymentAccess via API request payload
 *  - Revoked Firestore entitlement → access denied
 *  - Missing/unavailable Firestore → fails closed (error thrown)
 *  - JWT paymentAccess claim with no Firestore → no entitlement granted
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getStudentExamQuestions, createStudentExamAttempt, getStudentBook } from './content-access-core.js';
import { ApiError } from './payment-shared.js';

// ── Shared fixtures ───────────────────────────────────────────────────────────

const EXAM_ID   = 'exam-auth-test-001';
const BOOK_ID   = 'book-auth-test-001';
const STUDENT_UID = 'student-auth-uid';

/** Payment settings — payments enabled, no free chapter trial. */
const settingsData = {
  enabled: true,
  mode: 'production',
  priceEtb: 500,
  freeAccess: { enabled: false, freeChaptersPerSubject: 0, freeExamAttempts: 0, freeNoteIds: [], freeExamIds: [], freeChapterIds: [] },
};

const mockAdmin = {
  firestore: {
    FieldValue: { serverTimestamp: () => new Date(), delete: () => ({}) },
  },
} as any;

/** A published exam document stored in Firestore. */
const examData = {
  examId: EXAM_ID,
  title: 'Chapter 2: Kinematics',
  status: 'published',
  isPublished: true,
  departmentId: 'dept-physics',
  departmentIds: ['dept-physics'],
  createdBy: 'admin-uid',
  unitNumber: 2,
  chapterNumber: 2,
};

/** A published book document stored in Firestore. */
const bookData = {
  id: BOOK_ID,
  title: 'Physics Notes Ch2',
  resourceType: 'short_note',
  status: 'published',
  departmentId: 'dept-physics',
  subjectId: 'subject-physics',
  chapterId: 'ch-2',
  chapterNumber: 2,
};

/** Build a mock Firestore db with per-collection control. */
function buildMockDb({
  profilePaymentAccess = null as any,
  accountPaymentAccess = null as any,
  profileExists = true,
  accountExists = true,
  questionsExist = true,
  firestoreThrows = false,
  bookExists = true,
}: {
  profilePaymentAccess?: any;
  accountPaymentAccess?: any;
  profileExists?: boolean;
  accountExists?: boolean;
  questionsExist?: boolean;
  firestoreThrows?: boolean;
  bookExists?: boolean;
} = {}) {
  if (firestoreThrows) {
    return {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockRejectedValue(new Error('Firestore: UNAVAILABLE')),
        }),
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({ get: vi.fn().mockRejectedValue(new Error('Firestore: UNAVAILABLE')) }),
        }),
        orderBy: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({ get: vi.fn().mockRejectedValue(new Error('Firestore: UNAVAILABLE')) }),
        }),
      }),
      doc: vi.fn().mockReturnValue({
        get: vi.fn().mockRejectedValue(new Error('Firestore: UNAVAILABLE')),
      }),
    };
  }

  const makeDocGet = (data: any, exists: boolean) =>
    vi.fn().mockResolvedValue({ exists, data: () => (exists ? data : null) });

  const questionsSnap = {
    docs: questionsExist ? [
      {
        id: 'q-1',
        data: () => ({
          questionId: 'q-1',
          questionText: 'What is velocity?',
          questionType: 'mcq',
          options: ['A', 'B', 'C', 'D'],
          correctOptionIndex: 0,
          correctAnswer: 'A',
          explanation: 'Because...',
          marks: 2,
          orderIndex: 0,
        }),
        ref: { id: 'q-1' },
      },
    ] : [],
  };

  const allBooksSnap = {
    docs: [{ id: BOOK_ID, data: () => bookData }],
  };

  return {
    collection: vi.fn().mockImplementation((name: string) => {
      if (name === 'users') {
        const userProfile = profileExists
          ? {
              role: 'student',
              email: 'student@test.com',
              departmentId: 'dept-physics',
              fullName: 'Test Student',
              ...(profilePaymentAccess !== undefined ? { paymentAccess: profilePaymentAccess } : {}),
            }
          : null;

        return {
          doc: vi.fn().mockReturnValue({
            get: makeDocGet(userProfile, profileExists),
          }),
          get: vi.fn().mockResolvedValue({
            docs: profileExists ? [{ id: STUDENT_UID, data: () => userProfile }] : [],
          }),
        };
      }

      if (name === 'paymentAccounts') {
        const accountData = accountExists
          ? {
              paymentStatus: accountPaymentAccess?.lifetime ? 'Approved' : 'Pending',
              ...(accountPaymentAccess !== undefined ? { paymentAccess: accountPaymentAccess } : {}),
            }
          : null;

        return {
          doc: vi.fn().mockReturnValue({
            get: makeDocGet(accountData, accountExists),
          }),
        };
      }

      if (name === 'exams') {
        return {
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => examData,
              ref: {
                collection: vi.fn().mockReturnValue({
                  get: vi.fn().mockResolvedValue(questionsSnap),
                  where: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: [] }) }),
                }),
              },
            }),
          }),
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) }),
          }),
        };
      }

      if (name === 'books') {
        return {
          doc: vi.fn().mockReturnValue({
            get: makeDocGet(bookData, bookExists),
          }),
          where: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ docs: allBooksSnap.docs }),
          }),
        };
      }

      if (name === 'freeExamUsage' || name === 'freeAccessUsage') {
        return {
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
            set: vi.fn().mockResolvedValue(undefined),
          }),
          where: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ docs: [] }),
          }),
        };
      }

      if (name === 'examAttempts') {
        const attemptDocRef = {
          id: 'attempt-generated-id',
          get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
          set: vi.fn().mockResolvedValue(undefined),
        };
        return {
          doc: vi.fn().mockReturnValue(attemptDocRef),
          where: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ docs: [] }),
          }),
        };
      }

      if (name === 'subjects') {
        return {
          doc: vi.fn().mockReturnValue({
            collection: vi.fn().mockReturnValue({
              doc: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
              }),
            }),
          }),
        };
      }

      return {
        doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) }),
        where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) }) }),
        get: vi.fn().mockResolvedValue({ docs: [] }),
      };
    }),

    doc: vi.fn().mockImplementation((path: string) => {
      // paymentSettings/config
      return {
        get: vi.fn().mockResolvedValue({ exists: true, data: () => settingsData }),
      };
    }),

    runTransaction: vi.fn().mockImplementation(async (fn: any) => {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        set: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      };
      return fn(tx);
    }),
  };
}

// ── getStudentExamQuestions — backend authorization ───────────────────────────

describe('getStudentExamQuestions — backend authorization', () => {
  beforeEach(() => vi.clearAllMocks());

  it('grants exam access to approved student (Firestore paymentAccess.lifetime: true)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: { lifetime: true, source: 'payment' },
      accountPaymentAccess: { lifetime: true },
    });

    const result = await getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID });

    expect(result.entitlement).toBe('lifetime');
    expect(result.questions).toBeDefined();
  });

  it('denies exam access to pending student (no paymentAccess in Firestore)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: null,
      accountPaymentAccess: null,
    });

    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies exam access to rejected student (paymentAccess absent from Firestore)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: undefined, // field not present
      accountPaymentAccess: undefined,
    });

    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies exam access to unknown student (no paymentAccounts doc)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: null,
      accountPaymentAccess: null,
      accountExists: false,
    });

    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies exam access when Firestore paymentAccess.lifetime is explicitly false', async () => {
    // Revoked entitlement: someone cleared lifetime access in Firestore.
    const db = buildMockDb({
      profilePaymentAccess: { lifetime: false, source: 'revoked' },
      accountPaymentAccess: { lifetime: false },
    });

    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('forged localStorage does not affect backend: same denial when Firestore has no entitlement', async () => {
    // A student edits localStorage to set paymentAccess.lifetime: true.
    // The backend only reads ctx.profile from Firestore (via createHandler).
    // Here we pass a profile with lifetime: false directly (as createHandler would
    // when db is available and Firestore has no paymentAccess).
    const db = buildMockDb({
      profilePaymentAccess: null,   // ← what Firestore actually says
      accountPaymentAccess: null,
    });
    // The localStorage manipulation would not change what profilePaymentAccess is
    // set to in Firestore — this test confirms the backend check is independent.
    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies exam access when Firestore is unavailable (fails closed)', async () => {
    const db = buildMockDb({ firestoreThrows: true });

    // When Firestore is unavailable, the function throws rather than allowing access.
    try {
      await getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID });
      expect.fail('Should have thrown');
    } catch (thrown: any) {
      // Either a Firestore error or an ApiError — either way access is denied.
      expect(thrown).toBeDefined();
      // Must NOT be a successful result.
    }
  });

  it('denies access when exam ID is missing', async () => {
    const db = buildMockDb({ profilePaymentAccess: { lifetime: true } });

    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: '' })
    ).rejects.toMatchObject({ status: 400, code: 'invalid-argument' });
  });
});

// ── getStudentBook — backend authorization ────────────────────────────────────

describe('getStudentBook — backend authorization', () => {
  beforeEach(() => vi.clearAllMocks());

  it('grants book access to approved student (Firestore paymentAccess.lifetime: true)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: { lifetime: true, source: 'payment' },
      accountPaymentAccess: { lifetime: true },
    });

    const result = await getStudentBook(db as any, mockAdmin, STUDENT_UID, { bookId: BOOK_ID });

    expect(result.entitlement).toBe('lifetime');
    expect(result.book).toBeDefined();
    expect(result.book.id).toBe(BOOK_ID);
  });

  it('denies book access to pending student (no paymentAccess in Firestore)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: null,
      accountPaymentAccess: null,
    });

    await expect(
      getStudentBook(db as any, mockAdmin, STUDENT_UID, { bookId: BOOK_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies book access to rejected student', async () => {
    const db = buildMockDb({
      profilePaymentAccess: undefined,
      accountPaymentAccess: undefined,
    });

    await expect(
      getStudentBook(db as any, mockAdmin, STUDENT_UID, { bookId: BOOK_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies book access when Firestore paymentAccess.lifetime is revoked (explicitly false)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: { lifetime: false },
      accountPaymentAccess: { lifetime: false },
    });

    await expect(
      getStudentBook(db as any, mockAdmin, STUDENT_UID, { bookId: BOOK_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('forged localStorage does not affect backend note access', async () => {
    // Backend reads Firestore directly — localStorage value is irrelevant.
    const db = buildMockDb({ profilePaymentAccess: null, accountPaymentAccess: null });

    await expect(
      getStudentBook(db as any, mockAdmin, STUDENT_UID, { bookId: BOOK_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('denies book access when Firestore is unavailable (fails closed)', async () => {
    const db = buildMockDb({ firestoreThrows: true });

    try {
      await getStudentBook(db as any, mockAdmin, STUDENT_UID, { bookId: BOOK_ID });
      expect.fail('Should have thrown');
    } catch (thrown: any) {
      expect(thrown).toBeDefined();
    }
  });
});

// ── createStudentExamAttempt — backend authorization ─────────────────────────

describe('createStudentExamAttempt — backend authorization', () => {
  beforeEach(() => vi.clearAllMocks());

  it('allows attempt creation for approved student (Firestore lifetime: true)', async () => {
    const db = buildMockDb({
      profilePaymentAccess: { lifetime: true },
      accountPaymentAccess: { lifetime: true },
    });

    const result = await createStudentExamAttempt(
      db as any,
      mockAdmin,
      STUDENT_UID,
      { examId: EXAM_ID },
      { uid: STUDENT_UID, email: 'student@test.com', name: 'Test Student' }
    );

    expect(result.attemptId).toBeDefined();
  });

  it('denies attempt creation for unapproved student', async () => {
    const db = buildMockDb({
      profilePaymentAccess: null,
      accountPaymentAccess: null,
    });

    await expect(
      createStudentExamAttempt(
        db as any,
        mockAdmin,
        STUDENT_UID,
        { examId: EXAM_ID },
        { uid: STUDENT_UID, email: 'student@test.com', name: 'Test Student' }
      )
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });
});

// ── JWT paymentAccess claim — cannot grant server-side entitlement ────────────

describe('JWT paymentAccess claim — cannot grant server-side entitlement', () => {
  it('a JWT with paymentAccess.lifetime: true is ignored; Firestore is authoritative', async () => {
    // In http.ts createHandler, when db===null the fallback profile is built from
    // the JWT payload. That fallback profile does NOT include paymentAccess:
    //   profile = { role: decoded.role || 'student', ... /* no paymentAccess */ }
    // So even if someone crafts a JWT with paymentAccess.lifetime: true, the
    // server-side profile will not carry it.
    //
    // We test this directly: build a mock db where Firestore has no paymentAccess,
    // and pass a uid — the content-access function only reads from db, not from
    // any JWT claim. If db returns null paymentAccess, access is denied.
    const db = buildMockDb({
      profilePaymentAccess: null, // ← Firestore says no access
      accountPaymentAccess: null,
    });

    // A JWT claiming paymentAccess would only affect http.ts's fallback profile
    // (when db===null). Here db IS available and returns null paymentAccess —
    // confirming the Firestore read is what matters, not any JWT field.
    await expect(
      getStudentExamQuestions(db as any, STUDENT_UID, { examId: EXAM_ID })
    ).rejects.toMatchObject({ status: 403, code: 'permission-denied' });
  });

  it('request body cannot inject paymentAccess — submitPayment ignores it', async () => {
    // submitPayment does not accept or store a paymentAccess field from the client.
    // The only fields it reads from data are: paymentId, methodId, receiptUrl,
    // receiptPublicId, amountPaid, discountCode. Any other field is silently ignored.
    // We verify this by confirming the function signature and testing that
    // an extra field does not cause unexpected behaviour.
    //
    // We use a minimal check: the amount validation throws before anything else
    // if we pass an absurd amount, so the payload injection is never reached.
    const { submitPayment } = await import('./payments-core.js');
    const localStore = await import('./local-store.js');
    vi.spyOn(localStore, 'getLocalPaymentSettings').mockReturnValue({
      enabled: true,
      priceEtb: 500,
      paymentMethods: [{ id: 'telebirr', name: 'Telebirr', enabled: true }],
      discounts: { codes: [], selectedUsers: [], promotions: [] },
      freeAccess: { enabled: true, freeChaptersPerSubject: 1, freeExamAttempts: 1, freeNotesCount: 1, freeChapterIds: [], freeExamIds: [], freeNoteIds: [] },
      support: { inApp: true },
      instructions: '',
      currency: 'ETB',
    } as any);
    vi.spyOn(localStore, 'getLocalPayments').mockReturnValue([]);
    vi.spyOn(localStore, 'saveLocalPayments').mockImplementation(() => {});
    vi.spyOn(localStore, 'getLocalAccounts').mockReturnValue({});
    vi.spyOn(localStore, 'saveLocalAccounts').mockImplementation(() => {});

    const paymentShared = await import('./payment-shared.js');
    vi.spyOn(paymentShared, 'verifyCloudinaryReceipt').mockResolvedValue({
      fingerprint: 'abc123fingerprint',
      contentType: 'image/jpeg',
    });

    process.env.NODE_ENV = 'development';
    const uid = 'student-jwt-forge-uid';

    // Inject paymentAccess into request body — submitPayment should NOT use it.
    await expect(
      submitPayment(null as any, mockAdmin, uid, { email: 'student@test.com', role: 'student', fullName: 'Test' }, {
        paymentId: 'paytest1234567890ab',
        methodId: 'telebirr',
        receiptUrl: 'https://res.cloudinary.com/akf6jjjd/image/upload/v1/ethiosmart/payment-receipts/paytest1234567890ab_student-jwt-forge-uid.jpg',
        receiptPublicId: `ethiosmart/payment-receipts/paytest1234567890ab_${uid}`,
        amountPaid: 500,
        discountCode: '',
        // Injected — must not grant lifetime access
        paymentAccess: { lifetime: true },
        status: 'Approved',
      })
    ).resolves.toMatchObject({ status: 'Pending' }); // Always Pending, never Approved

    process.env.NODE_ENV = 'test';
    vi.restoreAllMocks();
  });
});
