import { describe, expect, it } from 'vitest';

import en from '../../../src/i18n/en.json';
import es from '../../../src/i18n/es.json';

const purchasingKeys = [
  'priceListLinkedToSupplier',
  'priceListBaseUnitCost',
  'priceListConversionFactor',
  'priceListMinQuantity',
  'priceListRevisions',
  'priceListRevisionItems',
  'priceListRevisionPreview',
];

const inventoryKeys = [
  'inputBehavior',
  'behavior.SOLO_CONSUMO',
  'behavior.SOLO_VENTA',
  'behavior.AMBOS',
];

function valueAt(source: Record<string, unknown>, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (current, key) =>
        current && typeof current === 'object'
          ? (current as Record<string, unknown>)[key]
          : undefined,
      source,
    );
}

describe('price list and product i18n keys', () => {
  it.each([
    ['es', es],
    ['en', en],
  ])('defines the new purchasing keys in %s', (_locale, dictionary) => {
    for (const key of purchasingKeys) {
      expect(typeof valueAt(dictionary as Record<string, unknown>, `purchasing.${key}`)).toBe(
        'string',
      );
    }
  });

  it.each([
    ['es', es],
    ['en', en],
  ])('defines the new inventory keys in %s', (_locale, dictionary) => {
    for (const key of inventoryKeys) {
      expect(
        typeof valueAt(dictionary as Record<string, unknown>, `inventory.product.${key}`),
      ).toBe('string');
    }
  });
});
