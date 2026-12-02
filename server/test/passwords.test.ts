import { describe, expect, it } from 'vitest';
import { LoginThrottle } from '../src/LoginThrottle.js';
import { PasswordHasher } from '../src/PasswordHasher.js';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher();

  it('stores a one-way hash with its own salt', async () => {
    const first = await hasher.hash('korrekt häst batteri');
    const second = await hasher.hash('korrekt häst batteri');
    expect(first).toMatch(/^scrypt\$15\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(first).not.toContain('häst');
    expect(first).not.toBe(second);
    expect(await hasher.verify('korrekt häst batteri', first)).toBe(true);
    expect(await hasher.verify('korrekt häst batteri', second)).toBe(true);
    expect(await hasher.verify('korrekt hast batteri', first)).toBe(false);
  });

  it('treats the two Unicode forms of å as the same character', async () => {
    const stored = await hasher.hash('blåbärssylt 12');
    expect(await hasher.verify('blåbärssylt 12', stored)).toBe(true);
  });

  it('never matches a damaged or foreign hash', async () => {
    const stored = await hasher.hash('ett långt lösenord');
    const parts = stored.split('$');
    expect(await hasher.verify('ett långt lösenord', 'plain-text')).toBe(false);
    expect(await hasher.verify('ett långt lösenord', stored.replace('scrypt', 'md5'))).toBe(false);
    // Cost parameters that would need more memory than allowed are refused, not attempted.
    const greedy = ['scrypt', '20', '32', '1', parts[4], parts[5]].join('$');
    expect(await hasher.verify('ett långt lösenord', greedy)).toBe(false);
  });

  it('asks for long passwords and nothing else', () => {
    expect(PasswordHasher.problemWith('kort')).toMatch(/minst 10/);
    expect(PasswordHasher.problemWith('x'.repeat(257))).toMatch(/högst 256/);
    expect(PasswordHasher.problemWith('anna@example.com', 'Anna@example.com')).toMatch(
      /e-postadressen/,
    );
    expect(PasswordHasher.problemWith('tio tecken')).toBeUndefined();
  });
});

describe('LoginThrottle', () => {
  function throttle(options: { baseDelayMs?: number } = {}) {
    let now = 1_000_000;
    const instance = new LoginThrottle({ baseDelayMs: 0, ...options, now: () => now });
    return { instance, advance: (ms: number) => (now += ms) };
  }
  const fail = (t: LoginThrottle, keys: string[]) => {
    t.start(keys);
    t.finish(keys, false);
  };

  it('locks an account after five failures, for longer each time', () => {
    const { instance, advance } = throttle();
    const keys = LoginThrottle.keys('Anna@Example.com', '10.0.0.1');
    for (let i = 0; i < 4; i++) fail(instance, keys);
    expect(instance.refusal(keys)).toBe(0);
    fail(instance, keys);
    expect(instance.refusal(keys)).toBe(30);
    // Another address cannot be used to keep guessing at the same account.
    expect(instance.refusal(LoginThrottle.keys('anna@example.com', '10.0.0.2'))).toBe(30);
    advance(30_000);
    expect(instance.refusal(keys)).toBe(0);
    fail(instance, keys);
    expect(instance.refusal(keys)).toBe(60);
  });

  it('caps the lock at 15 minutes and forgets old failures', () => {
    const { instance, advance } = throttle();
    const keys = LoginThrottle.keys('anna@example.com', '10.0.0.1');
    for (let i = 0; i < 15; i++) fail(instance, keys);
    expect(instance.refusal(keys)).toBe(15 * 60);
    advance(16 * 60_000);
    expect(instance.refusal(keys)).toBe(0);
    fail(instance, keys);
    expect(instance.refusal(keys)).toBe(0);
  });

  it('clears an account on success, but not the address', () => {
    const { instance } = throttle();
    const keys = LoginThrottle.keys('anna@example.com', '10.0.0.1');
    for (let i = 0; i < 4; i++) fail(instance, keys);
    instance.start(keys);
    instance.finish(keys, true);
    for (let i = 0; i < 4; i++) fail(instance, keys);
    expect(instance.refusal(keys)).toBe(0);
    // The address has now seen eight failures, and locks at twenty.
    const other = LoginThrottle.keys('bo@example.com', '10.0.0.1');
    for (let i = 0; i < 12; i++) fail(instance, [`account:x${i}@example.com`, other[1]!]);
    expect(instance.refusal(other)).toBe(30);
  });

  it('refuses a second attempt for an account while one is being checked', () => {
    const { instance } = throttle({ baseDelayMs: 1000 });
    const keys = LoginThrottle.keys('anna@example.com', '10.0.0.1');
    instance.start(keys);
    expect(instance.refusal(LoginThrottle.keys('anna@example.com', '10.0.0.9'))).toBe(1);
    instance.finish(keys, false);
    expect(instance.refusal(keys)).toBe(0);
  });
});
