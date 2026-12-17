import { describe, expect, it } from 'vitest';
import { reorderSchema } from '../reorder.schema';

describe('reorderSchema', () => {
  it('acepta UUIDs hexadecimales con formato 8-4-4-4-12 sin exigir versión o variante', () => {
    expect(reorderSchema.safeParse({ ids: ['11111111-1111-1111-1111-111111111111'] }).success).toBe(true);
  });

  it('acepta un UUID v4', () => {
    expect(reorderSchema.safeParse({ ids: ['550e8400-e29b-41d4-a716-446655440000'] }).success).toBe(true);
  });

  it('rechaza valores que no tienen formato UUID', () => {
    expect(reorderSchema.safeParse({ ids: ['no-es-uuid'] }).success).toBe(false);
  });

  it('rechaza un array vacío', () => {
    expect(reorderSchema.safeParse({ ids: [] }).success).toBe(false);
  });
});
