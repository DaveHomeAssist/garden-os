import { describe, expect, it } from 'vitest';
import { createBuildMeta, resolveBuildCommit } from './dist-build-meta.mjs';

const SHA_A = 'a'.repeat(40);
const SHA_B = '0123456789abcdef0123456789abcdef01234567';
const noGit = () => { throw new Error('not a git checkout'); };

describe('resolveBuildCommit', () => {
  it('prefers a full GITHUB_SHA from CI', () => {
    expect(resolveBuildCommit({ env: { GITHUB_SHA: SHA_A.toUpperCase() }, runGit: () => SHA_B }))
      .toEqual({ commit: SHA_A, commitSource: 'GITHUB_SHA' });
  });

  it('falls back to git rev-parse HEAD for local builds', () => {
    expect(resolveBuildCommit({ env: {}, runGit: () => `${SHA_B}\n` }))
      .toEqual({ commit: SHA_B, commitSource: 'git' });
  });

  it('ignores a short or malformed GITHUB_SHA', () => {
    expect(resolveBuildCommit({ env: { GITHUB_SHA: 'abc1234' }, runGit: () => SHA_B }).commitSource).toBe('git');
  });

  it('records null instead of guessing when no commit is known', () => {
    expect(resolveBuildCommit({ env: {}, runGit: noGit })).toEqual({ commit: null, commitSource: null });
    expect(resolveBuildCommit({ env: {}, runGit: () => 'fatal: not a git repository' }).commit).toBeNull();
  });
});

describe('createBuildMeta', () => {
  it('stamps the build commit beside the existing fields', async () => {
    const meta = await createBuildMeta(undefined, { env: { GITHUB_SHA: SHA_B }, runGit: noGit });
    expect(meta.commit).toBe(SHA_B);
    expect(meta.commitSource).toBe('GITHUB_SHA');
    expect(meta).toHaveProperty('builtAtMs');
    expect(meta).toHaveProperty('sourceInputs');
  });
});
