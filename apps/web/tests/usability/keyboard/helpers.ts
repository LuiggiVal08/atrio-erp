import { expect, type Page } from '@playwright/test';

const MOCK_PRODUCTS = [
  {
    id: 'prod-1',
    name: 'Clavo 2" x 1/4',
    sku: 'CLV-001',
    barcode: '7791234567890',
    price: 150.0,
    stock: 100,
    taxRate: 16,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: true,
  },
  {
    id: 'prod-2',
    name: 'Tornillo Allen M8',
    sku: 'TRN-001',
    barcode: '7791234567891',
    price: 320.5,
    stock: 100,
    taxRate: 16,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: true,
  },
  {
    id: 'prod-3',
    name: 'Cable THHN #12',
    sku: 'CBL-001',
    barcode: '7791234567892',
    price: 9800.0,
    stock: 100,
    taxRate: 16,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: true,
  },
  {
    id: 'prod-4',
    name: 'Pintura Latex Blanco 4L',
    sku: 'PNT-001',
    barcode: '7791234567893',
    price: 12500.0,
    stock: 100,
    taxRate: 16,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: true,
  },
  {
    id: 'prod-5',
    name: 'Disco Corte 7"',
    sku: 'DSC-001',
    barcode: '7791234567894',
    price: 2250.0,
    stock: 100,
    taxRate: 16,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: true,
  },
  {
    id: 'prod-6',
    name: 'Cinta de enmascarar',
    sku: 'CTA-001',
    barcode: '7791234567895',
    price: 46.5,
    stock: 100,
    taxRate: 0,
    inventoryBehavior: 'RESALE',
    blockOnNoStock: true,
  },
];

const MOCK_CLIENTS = [
  {
    id: 'cli-1',
    name: 'Ferretería El Tornillo',
    taxId: 'J-12345678-9',
    documentId: 'V-12345678',
    email: 'ventas@tornillo.test',
  },
  {
    id: 'cli-2',
    name: 'Constructora Delta CA',
    taxId: 'J-98765432-1',
    documentId: 'V-98765432',
    email: 'contacto@delta.test',
  },
];

export async function setupMocks(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'atrio-auth',
      JSON.stringify({
        state: {
          token: 'test-token',
          user: {
            id: 'u-1',
            email: 'qa@atrio.test',
            name: 'María',
            locale: 'es',
            enabledModules: [],
            permissions: [],
            tenantId: 't-1',
          },
        },
        version: 0,
      }),
    );
    localStorage.setItem('x-tenant-id', 't-1');
  });

  return page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname.includes('/cash-payments/registers')) {
      return route.fulfill({
        json: [
          {
            id: 'reg-1',
            name: 'Caja Principal',
            currency: 'VED',
            balance: 0,
            isActive: true,
            createdAt: new Date().toISOString(),
          },
        ],
      });
    }

    if (url.pathname.includes('/cash-payments/payment-methods')) {
      return route.fulfill({
        json: [
          {
            id: 'pm-cash',
            name: 'Efectivo',
            type: 'CASH',
            destinationType: 'CASH_DRAWER',
            commissionRate: null,
            isActive: true,
          },
          {
            id: 'pm-debit',
            name: 'Débito',
            type: 'CARD_POS',
            destinationType: 'BANK_ACCOUNT',
            defaultAccountId: 'bank-1',
            commissionRate: 0,
            isActive: true,
          },
          {
            id: 'pm-credit',
            name: 'Crédito Visa',
            type: 'CARD_POS',
            destinationType: 'BANK_ACCOUNT',
            defaultAccountId: 'bank-1',
            commissionRate: 0.03,
            isActive: true,
          },
        ],
      });
    }

    if (url.pathname.includes('/cash-payments/bank-accounts')) {
      return route.fulfill({
        json: [
          {
            id: 'bank-1',
            bankName: 'Banco Test',
            accountNumber: '****1234',
            currency: 'VED',
            isActive: true,
          },
        ],
      });
    }

    if (url.pathname.includes('/cash-payments/wallets')) {
      return route.fulfill({ json: [] });
    }

    if (url.pathname.includes('/available-denominations')) {
      return route.fulfill({
        json: [
          { id: 'den-1', currency: 'VED', denomValue: 1, isActive: true, available: 3 },
          { id: 'den-2', currency: 'VED', denomValue: 50, isActive: true, available: 0 },
          { id: 'den-3', currency: 'USD', denomValue: 1, isActive: true, available: 10 },
        ],
      });
    }

    if (url.pathname.includes('/cash-payments/denominations')) {
      return route.fulfill({ json: [] });
    }

    if (url.pathname.includes('/inventory/warehouses/default')) {
      return route.fulfill({
        json: {
          id: 'wh-1',
          tenantId: 't-1',
          name: 'Almacén principal',
          branchId: null,
          code: 'WH-1',
          isActive: true,
          createdAt: new Date().toISOString(),
        },
      });
    }

    if (url.pathname.includes('/inventory/warehouses')) {
      return route.fulfill({
        json: [
          {
            id: 'wh-1',
            name: 'Almacén principal',
            code: 'WH-1',
            currency: 'VED',
            isActive: true,
          },
        ],
      });
    }

    if (url.pathname.includes('/pos/sessions')) {
      return route.fulfill({
        json: [
          {
            id: 'sess-1',
            cashRegisterId: 'reg-1',
            userId: 'u-1',
            openingBalance: 0,
            closingBalance: null,
            status: 'open',
            openedAt: new Date().toISOString(),
            closedAt: null,
          },
        ],
      });
    }

    if (url.pathname.includes('/inventory/products')) {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';

      if (!search) {
        return route.fulfill({ json: [] });
      }

      const results = MOCK_PRODUCTS.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search) ||
          p.barcode.includes(search),
      );
      return route.fulfill({ json: { data: results } });
    }

    if (url.pathname.includes('/client-vendor/clients')) {
      const results = MOCK_CLIENTS.filter((c) => {
        const search = url.searchParams.get('search')?.toLowerCase() ?? '';
        return (
          !search || c.name.toLowerCase().includes(search) || c.taxId.toLowerCase().includes(search)
        );
      });
      return route.fulfill({ json: { data: results } });
    }

    if (url.pathname.includes('/localization/currency-rates')) {
      return route.fulfill({ json: [] });
    }

    if (url.pathname.includes('/pos/quick-sale')) {
      const body = route.request().postDataJSON() as {
        total?: number;
        paymentAllocations?: Array<{ paymentMethodId?: string }>;
      };
      const base = Number(body?.total) || 0;
      const hasSurcharge = body?.paymentAllocations?.some(
        (item) => item.paymentMethodId === 'pm-credit',
      );
      const surchargeTotal = hasSurcharge ? Math.round(base * 0.03 * 100) / 100 : 0;
      const grandTotal = base + surchargeTotal;
      return route.fulfill({
        json: {
          id: 'sale-001',
          orderId: 'ORD-001',
          total: grandTotal,
          grandTotal,
          surchargeTotal,
          change: 0,
          changeAmount: 0,
          changeCurrency: 'VED',
          documentId: 'DOC-001',
        },
      });
    }

    return route.fulfill({ json: {} });
  });
}

export async function openPOS(page: Page) {
  await page.goto('/pos');
  await page.getByPlaceholder('Buscar producto (F2)...').waitFor({ state: 'visible' });
}

export async function addProductToCart(page: Page, query: string) {
  await page.keyboard.press('F2');
  const search = page.getByPlaceholder(/Buscar producto/);
  await expect(search).toBeVisible();
  await expect(search).toBeFocused();
  await search.fill(query);
  const results = page.getByRole('search', { name: 'Buscar producto' });
  await expect(results.getByText(new RegExp(query, 'i')).first()).toBeVisible({ timeout: 10000 });
  await search.press('Enter');
  await page.waitForTimeout(200);
}

export async function openNewPayment(page: Page, paymentNumber = 1) {
  await page.getByRole('button', { name: 'Agregar pago' }).click();
  return page.getByRole('dialog', { name: `Editar pago ${paymentNumber}` });
}

export async function openPaymentEditor(page: Page, paymentNumber = 1) {
  await page.getByRole('button', { name: `Editar pago ${paymentNumber}` }).click();
  return page.getByRole('dialog', { name: `Editar pago ${paymentNumber}` });
}

export async function ensurePaymentEditor(page: Page, paymentNumber = 1) {
  const dialog = page.getByRole('dialog', { name: `Editar pago ${paymentNumber}` });
  if (await dialog.count()) return dialog;
  const editButton = page.getByRole('button', { name: `Editar pago ${paymentNumber}` });
  return (await editButton.count())
    ? openPaymentEditor(page, paymentNumber)
    : openNewPayment(page, paymentNumber);
}

export async function choosePaymentMethod(page: Page, methodName: string, paymentNumber = 1) {
  const dialog = await ensurePaymentEditor(page, paymentNumber);
  await dialog.getByRole('button', { name: methodName }).click();
}

export async function savePaymentEditor(page: Page, paymentNumber = 1) {
  await page
    .getByRole('dialog', { name: `Editar pago ${paymentNumber}` })
    .getByRole('button', { name: 'Guardar pago' })
    .click();
}

export async function payExactAmount(page: Page) {
  await page.getByRole('heading', { name: 'Método de pago' }).waitFor();
  await expect(page.getByText('No hay un almacén configurado')).toHaveCount(0, { timeout: 15000 });
  await openNewPayment(page);
  await expect(page.getByLabel('Monto recibido')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /COBRAR/ }).click();
}
