import { describe, it, expect } from 'vitest';
import { isNewerTimestamp } from '../supabaseSync';
import { createInitialEmptyDatabase, DEFAULT_ADMIN_PASSWORD_HASHES } from '../defaults';
import { normalizeDatabaseState } from '../storage';
import { verifyPassword } from '@/lib/domain/security';

describe('Realtime workspace sync ordering', () => {
  it('treats strictly newer server timestamps as remote updates', () => {
    expect(isNewerTimestamp('2026-12-30T10:00:01.000Z', '2026-12-30T10:00:00.000Z')).toBe(true);
    expect(isNewerTimestamp('2026-12-30T10:00:00.000Z', '2026-12-30T10:00:00.000Z')).toBe(false);
    expect(isNewerTimestamp('2026-12-30T09:59:59.000Z', '2026-12-30T10:00:00.000Z')).toBe(false);
  });

  it('accepts any timestamp when no local sync exists yet and ignores missing values', () => {
    expect(isNewerTimestamp('2026-12-30T10:00:00.000Z', null)).toBe(true);
    expect(isNewerTimestamp(undefined, null)).toBe(false);
    expect(isNewerTimestamp('', '2026-12-30T10:00:00.000Z')).toBe(false);
  });
});

describe('Administrator credentials are stored hashed', () => {
  it('ships salted SHA-256 hashes (never plaintext) for default admins', () => {
    const db = createInitialEmptyDatabase();
    for (const admin of db.admins) {
      expect(admin.password?.startsWith('sha256:')).toBe(true);
      expect(admin.password).not.toContain('@123');
    }
  });

  it('verifies first-run passwords against the stored hashes', async () => {
    const db = createInitialEmptyDatabase();
    const father = db.admins.find((a) => a.username === 'father');
    expect(father).toBeDefined();
    await expect(verifyPassword('father@123', father?.password)).resolves.toBe(true);
    await expect(verifyPassword('wrong-password', father?.password)).resolves.toBe(false);
  });

  it('backfills hashed initial passwords only for known accounts during state normalization', () => {
    const legacy = createInitialEmptyDatabase();
    legacy.admins = [
      { ...legacy.admins[0], username: 'father', password: '' },
      { ...legacy.admins[1], username: 'custom_op', password: '' },
    ];
    const normalized = normalizeDatabaseState(legacy);
    expect(normalized.admins[0].password).toBe(DEFAULT_ADMIN_PASSWORD_HASHES.father);
    expect(normalized.admins[1].password).toBe('');
  });

  it('never promotes an admin to owner based on editable username/display name', () => {
    const db = createInitialEmptyDatabase();
    const target = db.admins.find((a) => a.id === 'admin-03');
    if (!target) throw new Error('admin-03 fixture missing');
    target.displayName = 'Father';
    target.username = 'father';
    target.role = 'billing_operator';
    target.isOwner = false;
    target.permissions = ['view'];
    const normalized = normalizeDatabaseState(db);
    const spoofed = normalized.admins.find((a) => a.id === 'admin-03');
    expect(spoofed?.isOwner).toBe(false);
    expect(spoofed?.role).toBe('billing_operator');
    expect(spoofed?.permissions).toEqual(['view']);
    expect(normalized.admins.find((a) => a.id === 'admin-01')?.isOwner).toBe(true);
  });

  it('normalizes legacy state with missing arrays instead of throwing', () => {
    const legacy = createInitialEmptyDatabase() as unknown as Record<string, unknown>;
    delete legacy.expenses;
    delete legacy.paymentReversals;
    delete legacy.qrTokens;
    delete legacy.qrAccessLogs;
    delete legacy.inventoryMovements;
    delete legacy.sequences;
    const normalized = normalizeDatabaseState(legacy as never);
    expect(normalized.expenses).toEqual([]);
    expect(normalized.paymentReversals).toEqual([]);
    expect(normalized.qrTokens).toEqual([]);
    expect(normalized.qrAccessLogs).toEqual([]);
    expect(normalized.inventoryMovements).toEqual([]);
    expect(normalized.sequences.invoiceSeq).toBe(0);
  });
});
