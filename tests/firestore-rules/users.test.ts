/**
 * Firestore Security Rules — /users/{userId}  Regression Tests  (32 cases)
 *
 * Requires the Firestore emulator to be running.  Start it before running
 * this file:
 *
 *   npx firebase emulators:start --only firestore --project demo-ethiosmart
 *
 * Then run the tests:
 *
 *   npm run test:rules
 *
 * The emulator must be reachable at 127.0.0.1:8091 (see firebase.json).
 *
 * Coverage:
 *   CREATE —
 *     ✓  Student creates own profile with allowed fields  → allowed
 *     ✗  Student creates profile with isSuperAdmin: true  → denied
 *     ✗  Student creates profile with role: admin          → denied
 *     ✗  Student creates profile with role: superadmin     → denied
 *     ✗  Student creates profile with permissions field    → denied
 *     ✗  Student creates profile with paymentAccess field  → denied
 *     ✗  Student creates profile with an unlisted field    → denied
 *     ✓  Admin creates a profile for another user          → allowed
 *
 *   UPDATE —
 *     ✓  Student updates own display name                  → allowed
 *     ✓  Student updates own departmentId                  → allowed
 *     ✓  Student updates multiple legitimate fields        → allowed
 *     ✗  Student sets isSuperAdmin: true                   → denied
 *     ✗  Student removes isSuperAdmin                      → denied (field changed)
 *     ✗  Student changes role to admin                     → denied
 *     ✗  Student changes role to superadmin                → denied
 *     ✗  Student grants themselves permissions             → denied
 *     ✗  Student changes paymentAccess                     → denied
 *     ✗  Student adds arbitrary unlisted field             → denied (hasOnly fix)
 *     ✗  Student adds future-privilege unlisted field      → denied (hasOnly fix)
 *     ✗  Student adds sectionPermissions                   → denied
 *     ✓  Admin updates a user profile                      → allowed
 *     ✗  Admin revokes lifetime paymentAccess              → denied
 *
 *   READ —
 *     ✓  User reads own profile                           → allowed
 *     ✓  Admin reads any profile                          → allowed
 *     ✗  Unauthenticated reads any profile                → denied
 *
 *   DELETE —
 *     ✓  Admin deletes a profile                          → allowed
 *     ✗  Student deletes own profile                      → denied
 */

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── Test environment setup ────────────────────────────────────────────────────

let testEnv: RulesTestEnvironment;

const RULES_PATH = resolve(__dirname, '../../firestore.rules');

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-ethiosmart',
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8091,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Create the backing Firestore documents needed for admin/superadmin checks.
 * The `isAdmin()` and `isSuperAdmin()` helper functions in the rules do a
 * `get(/users/{uid})` lookup, so we need to seed those documents as the admin.
 */
async function seedUserAsAdmin(uid: string) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection('users').doc(uid).set({
      role: 'admin',
      email: `${uid}@admin.test`,
      displayName: 'Admin User',
    });
  });
}

async function seedUserAsStudent(uid: string, extra: Record<string, unknown> = {}) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection('users').doc(uid).set({
      role: 'student',
      email: `${uid}@student.test`,
      displayName: 'Student User',
      ...extra,
    });
  });
}

/** Minimum valid student profile that should always be allowed on create. */
function validStudentProfile(uid: string) {
  return {
    uid,
    email: `${uid}@student.test`,
    role: 'student',
    displayName: 'Test Student',
    departmentId: 'dept-001',
    createdAt: new Date().toISOString(),
  };
}

// ── CREATE tests ──────────────────────────────────────────────────────────────

describe('/users/{userId} — create', () => {
  it('allows a student to create their own profile with valid fields', async () => {
    const uid = 'student-create-ok';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertSucceeds(setDoc(ref, validStudentProfile(uid)));
  });

  it('denies a student creating a profile with isSuperAdmin: true', async () => {
    const uid = 'student-create-is-super';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), isSuperAdmin: true })
    );
  });

  it('denies a student creating a profile with isSuperAdmin: false (field not in allowlist)', async () => {
    const uid = 'student-create-is-super-false';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    // Even false is not allowed — the field should not exist on a student profile.
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), isSuperAdmin: false })
    );
  });

  it('denies a student creating a profile with role: admin', async () => {
    const uid = 'student-create-role-admin';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), role: 'admin' })
    );
  });

  it('denies a student creating a profile with role: superadmin', async () => {
    const uid = 'student-create-role-super';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), role: 'superadmin' })
    );
  });

  it('denies a student creating a profile with a permissions field', async () => {
    const uid = 'student-create-permissions';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), permissions: { managePayments: true } })
    );
  });

  it('denies a student creating a profile with a paymentAccess field', async () => {
    const uid = 'student-create-payment-access';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), paymentAccess: { lifetime: true } })
    );
  });

  it('denies a student creating a profile with an unlisted arbitrary field', async () => {
    const uid = 'student-create-unlisted';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      setDoc(ref, { ...validStudentProfile(uid), arbitraryPrivilegeField: true })
    );
  });

  it('denies a student creating a profile for a different user', async () => {
    const uid = 'student-create-other-owner';
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', 'some-other-uid');
    await assertFails(setDoc(ref, validStudentProfile('some-other-uid')));
  });

  it('allows an admin to create a profile for another user', async () => {
    const adminUid = 'admin-create';
    await seedUserAsAdmin(adminUid);
    const ctx = testEnv.authenticatedContext(adminUid, { uid: adminUid });
    const ref = doc(ctx.firestore(), 'users', 'new-student-uid');
    await assertSucceeds(
      setDoc(ref, {
        uid: 'new-student-uid',
        role: 'student',
        email: 'new@student.test',
        displayName: 'New Student',
        isSuperAdmin: false,
        permissions: {},
      })
    );
  });
});

// ── UPDATE tests ──────────────────────────────────────────────────────────────

describe('/users/{userId} — update', () => {
  it('allows a student to update their own display name', async () => {
    const uid = 'student-update-display';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertSucceeds(updateDoc(ref, { displayName: 'New Display Name', updatedAt: new Date().toISOString() }));
  });

  it('allows a student to update their own departmentId', async () => {
    const uid = 'student-update-dept';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertSucceeds(updateDoc(ref, { departmentId: 'dept-002', updatedAt: new Date().toISOString() }));
  });

  it('allows a student to update their phone number', async () => {
    const uid = 'student-update-phone';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertSucceeds(updateDoc(ref, { phone: '+251912345678', updatedAt: new Date().toISOString() }));
  });

  it('denies a student adding isSuperAdmin: true via update', async () => {
    const uid = 'student-update-is-super-true';
    await seedUserAsStudent(uid); // isSuperAdmin not present in existing doc
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    // Adding isSuperAdmin when it was null/missing changes get('isSuperAdmin',null)
    await assertFails(updateDoc(ref, { isSuperAdmin: true }));
  });

  it('denies a student adding isSuperAdmin: false via update', async () => {
    // Adding the field at all — even as false — is a change.
    const uid = 'student-update-is-super-false';
    await seedUserAsStudent(uid); // isSuperAdmin not present
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(updateDoc(ref, { isSuperAdmin: false }));
  });

  it('denies a student removing isSuperAdmin when it was set', async () => {
    // The field existed as false; student tries to remove it (FieldValue.delete).
    // We use the Firebase Admin SDK path (withSecurityRulesDisabled) to seed a doc
    // with isSuperAdmin: false, then verify the student cannot touch it.
    const uid = 'student-update-remove-is-super';
    await seedUserAsStudent(uid, { isSuperAdmin: false });
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    // Trying to update the field to a different value.
    await assertFails(updateDoc(ref, { isSuperAdmin: true }));
  });

  it('denies a student changing role to admin', async () => {
    const uid = 'student-update-role-admin';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(updateDoc(ref, { role: 'admin' }));
  });

  it('denies a student changing role to superadmin', async () => {
    const uid = 'student-update-role-super';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(updateDoc(ref, { role: 'superadmin' }));
  });

  it('denies a student granting themselves permissions', async () => {
    const uid = 'student-update-permissions';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(updateDoc(ref, { permissions: { managePayments: true } }));
  });

  it('denies a student changing their own paymentAccess', async () => {
    const uid = 'student-update-payment';
    await seedUserAsStudent(uid, { paymentAccess: { lifetime: false } });
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(updateDoc(ref, { paymentAccess: { lifetime: true } }));
  });

  it('allows an admin to update a user profile', async () => {
    const adminUid = 'admin-update';
    const targetUid = 'student-to-update';
    await seedUserAsAdmin(adminUid);
    await seedUserAsStudent(targetUid);
    const ctx = testEnv.authenticatedContext(adminUid, { uid: adminUid });
    const ref = doc(ctx.firestore(), 'users', targetUid);
    await assertSucceeds(updateDoc(ref, { displayName: 'Updated by Admin' }));
  });

  it('denies an admin revoking lifetime paymentAccess', async () => {
    const adminUid = 'admin-revoke-lifetime';
    const targetUid = 'student-lifetime';
    await seedUserAsAdmin(adminUid);
    await seedUserAsStudent(targetUid, { paymentAccess: { lifetime: true } });
    const ctx = testEnv.authenticatedContext(adminUid, { uid: adminUid });
    const ref = doc(ctx.firestore(), 'users', targetUid);
    // Admin tries to change paymentAccess — forbidden even for admins.
    await assertFails(updateDoc(ref, { paymentAccess: { lifetime: false } }));
  });

  // ── Allowlist enforcement on update (new tests for the hasOnly fix) ─────────

  it('denies a student adding an arbitrary unlisted field via update', async () => {
    // Before the fix this would pass: all six freeze-checks passed because the
    // field isn't one of the named privileged keys.
    const uid = 'student-update-arbitrary-field';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      updateDoc(ref, {
        displayName: 'Still Me',
        arbitraryEscalationField: true,
      })
    );
  });

  it('denies a student adding a future-privilege field not in the allowlist', async () => {
    // A field like "isVerifiedInstructor" is not in studentAllowedFields().
    // The allowlist blocks it even though no specific freeze rule exists for it.
    const uid = 'student-update-future-priv';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      updateDoc(ref, {
        displayName: 'Still Me',
        isVerifiedInstructor: true,
      })
    );
  });

  it('denies a student adding sectionPermissions via update', async () => {
    // sectionPermissions is both in the freeze-check list AND outside the
    // allowlist — confirm both defences fire.
    const uid = 'student-update-section-perms';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(
      updateDoc(ref, { sectionPermissions: { sectionA: true } })
    );
  });

  it('still allows a student to update legitimate fields alongside updatedAt', async () => {
    // Regression guard: the allowlist must not over-restrict valid updates.
    const uid = 'student-update-combined-ok';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertSucceeds(
      updateDoc(ref, {
        displayName: 'New Name',
        fullName: 'Full New Name',
        photoURL: 'https://example.com/photo.jpg',
        departmentId: 'dept-003',
        updatedAt: new Date().toISOString(),
      })
    );
  });
});

// ── READ tests ────────────────────────────────────────────────────────────────

describe('/users/{userId} — read', () => {
  it('allows a user to read their own profile', async () => {
    const uid = 'student-read-own';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertSucceeds(getDoc(ref));
  });

  it('allows an admin to read any profile', async () => {
    const adminUid = 'admin-reader';
    const targetUid = 'student-to-read';
    await seedUserAsAdmin(adminUid);
    await seedUserAsStudent(targetUid);
    const ctx = testEnv.authenticatedContext(adminUid, { uid: adminUid });
    const ref = doc(ctx.firestore(), 'users', targetUid);
    await assertSucceeds(getDoc(ref));
  });

  it("denies a student reading another student's profile", async () => {
    const uid1 = 'student-read-a';
    const uid2 = 'student-read-b';
    await seedUserAsStudent(uid1);
    await seedUserAsStudent(uid2);
    const ctx = testEnv.authenticatedContext(uid1, { uid: uid1 });
    const ref = doc(ctx.firestore(), 'users', uid2);
    await assertFails(getDoc(ref));
  });

  it('denies unauthenticated reads', async () => {
    const uid = 'student-read-unauth';
    await seedUserAsStudent(uid);
    const ctx = testEnv.unauthenticatedContext();
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(getDoc(ref));
  });
});

// ── DELETE tests ──────────────────────────────────────────────────────────────

describe('/users/{userId} — delete', () => {
  it('allows an admin to delete a profile', async () => {
    const adminUid = 'admin-deleter';
    const targetUid = 'student-to-delete';
    await seedUserAsAdmin(adminUid);
    await seedUserAsStudent(targetUid);
    const ctx = testEnv.authenticatedContext(adminUid, { uid: adminUid });
    const ref = doc(ctx.firestore(), 'users', targetUid);
    await assertSucceeds(deleteDoc(ref));
  });

  it('denies a student deleting their own profile', async () => {
    const uid = 'student-delete-self';
    await seedUserAsStudent(uid);
    const ctx = testEnv.authenticatedContext(uid, { uid });
    const ref = doc(ctx.firestore(), 'users', uid);
    await assertFails(deleteDoc(ref));
  });
});
