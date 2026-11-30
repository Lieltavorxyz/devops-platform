// @vitest-environment node
// Content validation. On an interview-prep site a broken question is a bug:
// duplicate ids, an out-of-range correctIndex or a dead KB link must fail CI.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { categories as quizCategories, questions as quizQuestions } from './apps/quiz/data/quizData';
import { interviewCategories, interviewQuestions } from './apps/interview/data/questions';

const DIFFICULTIES = ['easy', 'normal', 'hard', 'expert'];

function kbRoutes() {
  const src = readFileSync(new URL('./apps/knowledge/App.jsx', import.meta.url), 'utf8');
  const paths = [...src.matchAll(/<Route path="([^"*]+)"/g)].map((m) => m[1]);
  return new Set(paths.map((p) => (p === '/' ? '/knowledge' : `/knowledge/${p}`)));
}

function duplicates(list) {
  return list.filter((v, i) => list.indexOf(v) !== i);
}

describe('quiz content', () => {
  const categoryIds = quizCategories.map((c) => c.id);

  it('has unique question ids', () => {
    expect(duplicates(quizQuestions.map((q) => q.id))).toEqual([]);
  });

  it('every question is well formed', () => {
    const problems = quizQuestions.flatMap((q) => {
      const p = [];
      if (!categoryIds.includes(q.category)) p.push(`${q.id}: unknown category ${q.category}`);
      if (!DIFFICULTIES.includes(q.difficulty)) p.push(`${q.id}: bad difficulty ${q.difficulty}`);
      if (!Array.isArray(q.options) || q.options.length < 2) p.push(`${q.id}: needs 2+ options`);
      else if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) {
        p.push(`${q.id}: correctIndex ${q.correctIndex} out of range`);
      }
      if (new Set(q.options ?? []).size !== (q.options ?? []).length) p.push(`${q.id}: duplicate options`);
      return p;
    });
    expect(problems).toEqual([]);
  });

  it('leaderboard migration allows exactly the quiz categories', () => {
    const migration = readFileSync(
      new URL('../k8s/pocketbase/pb_migrations/1764460800_create_scores.js', import.meta.url),
      'utf8',
    );
    const block = migration.match(/name: "category"[\s\S]*?values: \[([^\]]+)\]/);
    expect(block).not.toBeNull();
    const allowed = [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(allowed.sort()).toEqual([...categoryIds].sort());
  });
});

describe('interview content', () => {
  const categoryIds = interviewCategories.map((c) => c.id);
  const routes = kbRoutes();

  it('has unique question and category ids', () => {
    expect(duplicates(interviewQuestions.map((q) => q.id))).toEqual([]);
    expect(duplicates(categoryIds)).toEqual([]);
  });

  it('every question is well formed', () => {
    const problems = interviewQuestions.flatMap((q) => {
      const p = [];
      if (!categoryIds.includes(q.category)) p.push(`${q.id}: unknown category ${q.category}`);
      if (!q.question?.trim() || !q.answer?.trim()) p.push(`${q.id}: missing question or answer`);
      if (!Array.isArray(q.keyPoints) || q.keyPoints.length < 3) p.push(`${q.id}: needs 3+ keyPoints`);
      return p;
    });
    expect(problems).toEqual([]);
  });

  it('every category has questions', () => {
    const empty = categoryIds.filter((id) => !interviewQuestions.some((q) => q.category === id));
    expect(empty).toEqual([]);
  });

  it('every kbLink points at a real Knowledge Base route', () => {
    const dead = interviewQuestions.flatMap((q) =>
      (q.kbLinks ?? []).filter((l) => !routes.has(l.path)).map((l) => `${q.id} -> ${l.path}`),
    );
    expect(dead).toEqual([]);
  });
});
