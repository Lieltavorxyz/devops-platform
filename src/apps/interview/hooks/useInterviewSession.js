import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { interviewQuestions } from '../data/questions';

const SESSION_KEY = 'interview.session';
const HISTORY_KEY = 'interview.history';
const HISTORY_LIMIT = 10;

function readSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSession(session) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore quota / privacy errors
  }
}

function clearSessionStorage() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

function pushHistoryEntry(entry) {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = [entry, ...list].slice(0, HISTORY_LIMIT);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

/**
 * Session shape persisted in sessionStorage:
 *   { queue: [id,...], index, ratings: {id:rating}, revealed: {id:true}, startedAt }
 */
export function useInterviewSession() {
  const [session, setSession] = useState(() => readSession());

  // Persist on every change.
  useEffect(() => {
    if (session) writeSession(session);
  }, [session]);

  const start = useCallback((queue) => {
    const fresh = {
      queue,
      index: 0,
      ratings: {},
      revealed: {},
      answers: {},
      startedAt: Date.now(),
    };
    writeSession(fresh);
    setSession(fresh);
    return fresh;
  }, []);

  const currentQuestion = useMemo(() => {
    if (!session || session.queue.length === 0) return null;
    const id = session.queue[session.index];
    return interviewQuestions.find((q) => q.id === id) || null;
  }, [session]);

  const revealed = useMemo(() => {
    if (!session || !currentQuestion) return false;
    return !!session.revealed[currentQuestion.id];
  }, [session, currentQuestion]);

  const rating = useMemo(() => {
    if (!session || !currentQuestion) return null;
    return session.ratings[currentQuestion.id] || null;
  }, [session, currentQuestion]);

  const userAnswer = useMemo(() => {
    if (!session || !currentQuestion) return '';
    return session.answers?.[currentQuestion.id] ?? '';
  }, [session, currentQuestion]);

  const setAnswer = useCallback((text) => {
    setSession((prev) => {
      if (!prev) return prev;
      const id = prev.queue[prev.index];
      if (!id) return prev;
      return { ...prev, answers: { ...prev.answers, [id]: text } };
    });
  }, []);

  const reveal = useCallback(() => {
    setSession((prev) => {
      if (!prev) return prev;
      const id = prev.queue[prev.index];
      if (!id) return prev;
      if (prev.revealed[id]) return prev;
      return { ...prev, revealed: { ...prev.revealed, [id]: true } };
    });
  }, []);

  const rate = useCallback((r) => {
    setSession((prev) => {
      if (!prev) return prev;
      const id = prev.queue[prev.index];
      if (!id) return prev;
      return { ...prev, ratings: { ...prev.ratings, [id]: r } };
    });
  }, []);

  const finish = useCallback(() => {
    const current = readSession();
    if (!current) return null;
    const entry = {
      id: `session_${current.startedAt}`,
      startedAt: current.startedAt,
      finishedAt: Date.now(),
      queue: current.queue,
      ratings: current.ratings,
    };
    pushHistoryEntry(entry);
    clearSessionStorage();
    setSession(null);
    return entry;
  }, []);

  // Side effects (history write, storage clear) stay outside the state
  // updater: StrictMode runs updaters twice in dev. Both branches are
  // idempotent per click, so a double press (Enter + click, key repeat)
  // before React re-renders neither records the session twice nor skips a
  // question, and the functional update keeps a just-typed answer.
  const finishedRef = useRef(null);
  const next = useCallback(() => {
    if (!session) return null;
    if (session.index + 1 >= session.queue.length) {
      if (finishedRef.current === session.startedAt) return null;
      finishedRef.current = session.startedAt;
      const entry = {
        id: `session_${session.startedAt}`,
        startedAt: session.startedAt,
        finishedAt: Date.now(),
        queue: session.queue,
        ratings: session.ratings,
      };
      pushHistoryEntry(entry);
      clearSessionStorage();
      setSession(null);
      return entry;
    }
    const from = session.index;
    setSession((prev) =>
      prev && prev.startedAt === session.startedAt && prev.index === from
        ? { ...prev, index: from + 1 }
        : prev,
    );
    return null;
  }, [session]);

  const restart = useCallback(() => {
    clearSessionStorage();
    setSession(null);
  }, []);

  return {
    queue: session?.queue ?? [],
    index: session?.index ?? 0,
    currentQuestion,
    revealed,
    rating,
    userAnswer,
    setAnswer,
    ratings: session?.ratings ?? {},
    startedAt: session?.startedAt ?? null,
    reveal,
    rate,
    next,
    finish,
    restart,
    start,
    isEmpty: !session || !session.queue || session.queue.length === 0,
  };
}
