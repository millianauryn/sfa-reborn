// Master-data entity registry for the web inline-editing CRUD: writable
// fields per entity, all admin-gated. childCheck refuses deletes with children.
import { schema } from '../db';

export const MASTER_ENTITIES: Record<string, {
  table: any;
  fields: string[];
  childCheck?: { table: any; column: string; message: string };
  enumCheck?: { field: string; values: string[] };
}> = {
  divisions: { table: schema.divisions, fields: ['name', 'code', 'isActive'] },
  principals: {
    table: schema.principals, fields: ['name', 'code', 'address', 'divisionId', 'isActive'],
    childCheck: { table: schema.brands, column: 'principalId', message: 'Principal masih memiliki brand' },
  },
  brands: { table: schema.brands, fields: ['name', 'principalId', 'isActive', 'barcode', 'priceKarton', 'priceBox', 'pricePcs', 'promo', 'externalCode'] },
  regions: {
    table: schema.regions, fields: ['name', 'isActive'],
    childCheck: { table: schema.branches, column: 'regionId', message: 'Region masih memiliki cabang' },
  },
  branches: {
    table: schema.branches, fields: ['name', 'code', 'address', 'city', 'regionId', 'latitude', 'longitude', 'radiusM', 'isActive'],
    childCheck: { table: schema.positions, column: 'branchId', message: 'Cabang masih memiliki posisi sales' },
  },
  areas: {
    table: schema.areas, fields: ['code', 'name', 'branchId', 'isActive'],
  },
  positions: {
    table: schema.positions, fields: ['name', 'salesCode', 'positionType', 'joinDate', 'parentPositionId', 'branchId', 'active'],
    enumCheck: { field: 'positionType', values: ['BM', 'SPV', 'SALES'] },
  },
};

export function sanitizeMasterValues(
  entity: { fields: string[]; enumCheck?: { field: string; values: string[] } },
  input: Record<string, any>,
  { requireName }: { requireName: boolean },
): Record<string, unknown> | string {
  const values: Record<string, unknown> = {};
  for (const field of entity.fields) {
    if (input[field] === undefined) continue;
    const value = input[field];
    if (field === 'name') {
      if (requireName && !String(value ?? '').trim()) return 'name wajib diisi';
      values[field] = String(value).trim();
    } else if (['divisionId', 'principalId', 'regionId', 'branchId', 'parentPositionId', 'radiusM', 'priceKarton', 'priceBox', 'pricePcs'].includes(field)) {
      values[field] = value === null || value === '' ? null : Number(value);
    } else {
      values[field] = value === null || value === '' ? null : String(value);
    }
  }
  if (entity.enumCheck && values[entity.enumCheck.field] !== undefined) {
    if (!entity.enumCheck.values.includes(String(values[entity.enumCheck.field]))) {
      return `${entity.enumCheck.field} harus salah satu dari: ${entity.enumCheck.values.join(', ')}`;
    }
  }
  return values;
}
