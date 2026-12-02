import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Db } from '../src/Db.js';
import { LoginThrottle } from '../src/LoginThrottle.js';
import { Signups } from '../src/Signups.js';

// Applications through Google or Facebook, which the API tests cannot reach without the providers.
describe('Signups.fromProvider', () => {
  let db: Db;
  let signups: Signups;
  let now = 0;

  beforeEach(() => {
    db = new Db(':memory:', [{ name: 'Rut Root', email: 'root@example.com' }]);
    db.createUser({ email: 'member@example.com', name: 'Member', role: 'user' });
    signups = new Signups(db, new LoginThrottle({ baseDelayMs: 0 }), () => now);
  });
  afterEach(() => db.close());

  it('creates an application without a password', () => {
    expect(signups.fromProvider('Ny@Example.com', 'Nina Ny', 'Hej!', '10.0.0.1')).toBe('created');
    expect(db.listApplications()).toMatchObject([
      { email: 'ny@example.com', name: 'Nina Ny', note: 'Hej!', hasPassword: false },
    ]);
    expect(signups.fromProvider('ny@example.com', 'Nina Ny', undefined, '10.0.0.1')).toBe(
      'pending',
    );
  });

  it('leaves members and root users alone', () => {
    expect(signups.fromProvider('member@example.com', 'X', undefined, '10.0.0.1')).toBe('created');
    expect(signups.fromProvider('root@example.com', 'X', undefined, '10.0.0.1')).toBe('created');
    expect(db.countApplications()).toBe(0);
    expect(db.getUserByEmail('member@example.com')!.name).toBe('Member');
  });

  it('respects the setting and the limit per address', () => {
    for (let i = 0; i < 3; i++)
      signups.fromProvider(`a${i}@example.com`, 'A', undefined, '10.0.0.1');
    expect(signups.fromProvider('a3@example.com', 'A', undefined, '10.0.0.1')).toBe('limited');
    now += 61 * 60 * 1000;
    expect(signups.fromProvider('a3@example.com', 'A', undefined, '10.0.0.1')).toBe('created');
    db.setSettings({ signup_enabled: '0' });
    expect(signups.fromProvider('b@example.com', 'B', undefined, '10.0.0.2')).toBe('closed');
  });
});
