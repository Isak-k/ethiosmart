import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useLeaderboard, useSimpleLeaderboard } from './use-leaderboard';
import * as simpleLeaderboard from '@/lib/simple-leaderboard';
import type { LeaderboardEntry } from '@/lib/simple-leaderboard';

// Mock @/lib/simple-leaderboard so no real Firebase is initialised.
vi.mock('@/lib/simple-leaderboard', () => ({
  getSimpleLeaderboard: vi.fn(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeEntry(overrides: Partial<LeaderboardEntry> = {}): LeaderboardEntry {
  return {
    studentId: 'student-1',
    displayName: 'Test Student',
    email: 'test@example.com',
    departmentId: 'dept-123',
    bestScore: 90,
    averageScore: 85.5,
    totalAttempts: 3,
    rankPosition: 1,
    lastExamDate: new Date('2024-06-01'),
    improvementTrend: 2,
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('useLeaderboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should initialize with loading state', () => {
    // Never resolves so the hook stays in loading state.
    vi.mocked(simpleLeaderboard.getSimpleLeaderboard).mockReturnValue(
      new Promise(() => {})
    );

    const { result } = renderHook(() => useLeaderboard('dept-123'));

    expect(result.current.loading).toBe(true);
    expect(result.current.entries).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('should fetch leaderboard data successfully', async () => {
    const mockEntries: LeaderboardEntry[] = [
      makeEntry({ studentId: 'student-1', displayName: 'Alice', rankPosition: 1, bestScore: 95 }),
      makeEntry({ studentId: 'student-2', displayName: 'Bob',   rankPosition: 2, bestScore: 88 }),
    ];

    vi.mocked(simpleLeaderboard.getSimpleLeaderboard).mockResolvedValue(mockEntries);

    const { result } = renderHook(() => useLeaderboard('dept-123'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.entries).toHaveLength(2);
    expect(result.current.entries[0].displayName).toBe('Alice');
    expect(result.current.entries[1].displayName).toBe('Bob');
    // totalStudents is derived from entries.length in the hook
    expect(result.current.totalStudents).toBe(2);
    expect(result.current.error).toBeNull();
  });

  it('should expose all LeaderboardEntry fields on each entry', async () => {
    const entry = makeEntry({
      studentId:        'sid-99',
      displayName:      'Full Fields Student',
      email:            'full@example.com',
      departmentId:     'dept-abc',
      bestScore:        78,
      averageScore:     72.3,
      totalAttempts:    5,
      rankPosition:     3,
      lastExamDate:     new Date('2024-05-15'),
      improvementTrend: -1,
    });

    vi.mocked(simpleLeaderboard.getSimpleLeaderboard).mockResolvedValue([entry]);

    const { result } = renderHook(() => useLeaderboard('dept-abc'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    const e = result.current.entries[0];
    expect(e.studentId).toBe('sid-99');
    expect(e.displayName).toBe('Full Fields Student');
    expect(e.email).toBe('full@example.com');
    expect(e.departmentId).toBe('dept-abc');
    expect(e.bestScore).toBe(78);
    expect(e.averageScore).toBe(72.3);
    expect(e.totalAttempts).toBe(5);
    expect(e.rankPosition).toBe(3);
    expect(e.lastExamDate).toBeInstanceOf(Date);
    expect(e.improvementTrend).toBe(-1);
  });

  it('should handle fetch errors', async () => {
    vi.mocked(simpleLeaderboard.getSimpleLeaderboard).mockRejectedValue(
      new Error('Network error')
    );

    const { result } = renderHook(() => useLeaderboard('dept-123'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('Network error');
    expect(result.current.entries).toEqual([]);
    expect(result.current.totalStudents).toBe(0);
  });

  it('should handle empty leaderboard', async () => {
    vi.mocked(simpleLeaderboard.getSimpleLeaderboard).mockResolvedValue([]);

    const { result } = renderHook(() => useLeaderboard('dept-123'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.entries).toEqual([]);
    expect(result.current.totalStudents).toBe(0);
    expect(result.current.error).toBeNull();
  });

  it('should refetch when departmentId changes', async () => {
    const dept1Entries = [makeEntry({ studentId: 's1', displayName: 'Dept1 Student', departmentId: 'dept-1', rankPosition: 1 })];
    const dept2Entries = [makeEntry({ studentId: 's2', displayName: 'Dept2 Student', departmentId: 'dept-2', rankPosition: 1 })];

    vi.mocked(simpleLeaderboard.getSimpleLeaderboard)
      .mockResolvedValueOnce(dept1Entries)
      .mockResolvedValueOnce(dept2Entries);

    const { result, rerender } = renderHook(
      ({ deptId }) => useLeaderboard(deptId),
      { initialProps: { deptId: 'dept-1' } }
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entries[0].displayName).toBe('Dept1 Student');

    rerender({ deptId: 'dept-2' });

    await waitFor(() => expect(result.current.entries[0].displayName).toBe('Dept2 Student'));

    expect(simpleLeaderboard.getSimpleLeaderboard).toHaveBeenCalledTimes(2);
    expect(simpleLeaderboard.getSimpleLeaderboard).toHaveBeenNthCalledWith(1, 'dept-1');
    expect(simpleLeaderboard.getSimpleLeaderboard).toHaveBeenNthCalledWith(2, 'dept-2');
  });

  it('should support manual refetch via refetch()', async () => {
    const firstEntries  = [makeEntry({ displayName: 'First Fetch',  rankPosition: 1 })];
    const secondEntries = [makeEntry({ displayName: 'Second Fetch', rankPosition: 1 })];

    vi.mocked(simpleLeaderboard.getSimpleLeaderboard)
      .mockResolvedValueOnce(firstEntries)
      .mockResolvedValueOnce(secondEntries);

    const { result } = renderHook(() => useLeaderboard('dept-123'));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.entries[0].displayName).toBe('First Fetch');

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.entries[0].displayName).toBe('Second Fetch');
    expect(simpleLeaderboard.getSimpleLeaderboard).toHaveBeenCalledTimes(2);
  });

  it('useSimpleLeaderboard and useLeaderboard return the same shape', async () => {
    const entries = [makeEntry()];
    vi.mocked(simpleLeaderboard.getSimpleLeaderboard).mockResolvedValue(entries);

    const { result: r1 } = renderHook(() => useSimpleLeaderboard('dept-123'));
    const { result: r2 } = renderHook(() => useLeaderboard('dept-123'));

    await waitFor(() => expect(r1.current.loading).toBe(false));
    await waitFor(() => expect(r2.current.loading).toBe(false));

    expect(Object.keys(r1.current).sort()).toEqual(Object.keys(r2.current).sort());
    expect(r1.current.entries).toHaveLength(r2.current.entries.length);
  });
});
