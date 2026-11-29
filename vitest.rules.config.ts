/**
 * Vitest configuration for Firestore Security Rules tests.
 *
 * These tests require the Firestore emulator to be running:
 *   npx firebase emulators:start --only firestore --project demo-ethiosmart
 *
 * The emulator listens on 127.0.0.1:8091 (see firebase.json).
 *
 * Run with:
 *   npm run test:rules
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Rules tests live under tests/firestore-rules/ at the project root,
    // kept separate from the src/**/*.test.ts suite so they never run in
    // jsdom or without the emulator.
    include: ['tests/**/*.test.ts'],
    // No setupFiles needed — rules tests do their own environment setup
    // via initializeTestEnvironment.
    setupFiles: [],
    // Emulator tests are slower; give them more time.
    testTimeout: 30000,
  },
});
