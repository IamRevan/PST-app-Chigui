process.env.NODE_ENV = 'test';

import prisma, { disconnectPrisma } from '../../../src/config/prisma';

describe('Prisma client against panqueo_test', () => {
  afterAll(async () => {
    await disconnectPrisma();
  });

  test('responds to $queryRaw SELECT 1', async () => {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`SELECT 1`;
    expect(Array.isArray(rows)).toBe(true);
    expect(rows).toHaveLength(1);
    expect(Object.values(rows[0])[0]).toBe(1);
  });

  test('performs full create, read, update, and delete cycle on proveedores', async () => {
    const now = new Date();
    const nombreInicial = `Proveedor Prisma Test ${Date.now()}`;
    let creadoId: number | null = null;

    try {
      const creado = await prisma.proveedores.create({
        data: {
          nombre: nombreInicial,
          contacto: 'Ana Test',
          telefono: '0414-0000000',
          direccion: 'Av. Prueba 123',
          created_at: now,
          updated_at: now,
        },
      });
      creadoId = creado.id_proveedor;
      expect(creado.id_proveedor).toBeGreaterThan(0);
      expect(creado.nombre).toBe(nombreInicial);

      const leido = await prisma.proveedores.findUnique({
        where: { id_proveedor: creadoId },
      });
      expect(leido).not.toBeNull();
      expect(leido?.contacto).toBe('Ana Test');

      const actualizado = await prisma.proveedores.update({
        where: { id_proveedor: creadoId },
        data: {
          contacto: 'Ana Actualizada',
          updated_at: new Date(),
        },
      });
      expect(actualizado.contacto).toBe('Ana Actualizada');
    } finally {
      if (creadoId !== null) {
        await prisma.proveedores.delete({
          where: { id_proveedor: creadoId },
        });
        const eliminado = await prisma.proveedores.findUnique({
          where: { id_proveedor: creadoId },
        });
        expect(eliminado).toBeNull();
      }
    }
  });
});
