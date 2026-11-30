import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useScores } from './useScores';

const submission = { category: 'kubernetes', difficulty: 'hard', score: 7, total: 10, nickname: '  ops-fan  ' };

describe('useScores.submitScore', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('posts the score without the device fingerprint', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });
    const result = await useScores().submitScore(submission);

    expect(result).toEqual({ ok: true, remote: true });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ category: 'kubernetes', difficulty: 'hard', score: 7, total: 10, pct: 70, nickname: 'ops-fan' });
    expect(body).not.toHaveProperty('device_fp');
  });

  it('keeps the score locally and warns when the backend is down', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('network down'));
    const result = await useScores().submitScore(submission);

    expect(result).toEqual({ ok: true, remote: false });
    expect(JSON.parse(localStorage.getItem('lb_kubernetes_hard'))).toHaveLength(1);
    expect(console.warn).toHaveBeenCalled();
  });

  it('rate-limits a second submission within a minute', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true });
    const { submitScore } = useScores();
    await submitScore(submission);
    expect(await submitScore(submission)).toEqual({ ok: false, reason: 'rate_limited' });
  });
});

describe('useScores.getLeaderboard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('refuses filter injection through URL params', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const res = await useScores().getLeaderboard('x"||id!="', 'easy');
    expect(res.items).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('queries PocketBase for valid slugs', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ nickname: 'a' }] }),
    });
    const res = await useScores().getLeaderboard('kubernetes', 'hard');
    expect(res).toEqual({ items: [{ nickname: 'a' }], source: 'remote' });
    expect(decodeURIComponent(fetchMock.mock.calls[0][0])).toContain('category="kubernetes"');
  });
});

