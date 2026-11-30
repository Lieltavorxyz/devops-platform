import { StrictMode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useInterviewSession } from './useInterviewSession';
import { interviewQuestions } from '../data/questions';

const wrapper = ({ children }) => <StrictMode>{children}</StrictMode>;
const history = () => JSON.parse(localStorage.getItem('interview.history') || '[]');

describe('useInterviewSession', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('advances through the queue and records the session once at the end', () => {
    const ids = interviewQuestions.slice(0, 2).map((q) => q.id);
    const { result } = renderHook(() => useInterviewSession(), { wrapper });

    act(() => { result.current.start(ids); });
    expect(result.current.currentQuestion.id).toBe(ids[0]);

    act(() => { result.current.rate('ok'); });
    let entry;
    act(() => { entry = result.current.next(); });
    expect(entry).toBeNull();
    expect(result.current.currentQuestion.id).toBe(ids[1]);

    act(() => { result.current.rate('nailed'); });
    act(() => { entry = result.current.next(); });

    expect(entry).toMatchObject({ queue: ids, ratings: { [ids[0]]: 'ok', [ids[1]]: 'nailed' } });
    expect(result.current.isEmpty).toBe(true);
    // StrictMode double-invokes state updaters; history must still get one entry.
    expect(history()).toHaveLength(1);
    expect(sessionStorage.getItem('interview.session')).toBeNull();
  });
});
