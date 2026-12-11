import { expect, test, type Page } from '@playwright/test';

const API = 'http://localhost:5173/api/v1';
const TENANT_ID = '188a33c7-a5f4-438d-8db5-468c2175c044';
const TENANT_SLUG = 'demo';
const ADMIN_EMAIL = 'admin@demo.com';
const ADMIN_PASSWORD = 'TempPass123!';
let WAREHOUSE_ID: string;

type Json = Record<string, any>;

function unwrap(value: any): any {
  return value && typeof value === 'object' && 'data' in value && value.data !== undefined
    ? value.data
    : value;
}

function itemsOf(value: any): Json[] {
  const unwrapped = unwrap(value);
  return Array.isArray(unwrapped) ? unwrapped : (unwrapped?.items ?? unwrapped?.data ?? []);
}

async function callApi(page: Page, method: string, path: string, body?: unknown): Promise<any> {
  const token = await page.evaluate(() => {
    const raw = localStorage.getItem('atrio-auth');
    return raw ? JSON.parse(raw)?.state?.token : undefined;
  });
  expect(token, 'UI login must store an access token').toBeTruthy();

  const response = await page.request.fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Tenant-ID': TENANT_ID,
      'Content-Type': 'application/json',
    },
    data: body,
  });
  const text = await response.text();
  expect(response.ok(), `${method} ${path} -> ${response.status()}: ${text}`).toBeTruthy();
  return text ? unwrap(JSON.parse(text)) : null;
}

async function resolveDefaultWarehouseId(page: Page): Promise<string> {
  const warehouse = await callApi(page, 'GET', '/inventory/warehouses/default');
  const id = warehouse?.id;
  expect(id, 'default warehouse must exist').toBeTruthy();
  return String(id);
}

async function ensureOpenCashSession(page: Page): Promise<void> {
  const sessions = itemsOf(await callApi(page, 'GET', '/pos/sessions'));
  if (sessions.some((session) => session.status === 'open')) return;

  const registers = itemsOf(await callApi(page, 'GET', '/cash-payments/registers'));
  const register = registers.find((entry) => entry.isActive !== false);
  expect(register?.id, 'an active cash register must exist').toBeTruthy();
  await callApi(page, 'POST', '/cash-payments/sessions', {
    cashRegisterId: register!.id,
    openingBalance: 50,
  });
}

async function createProduct(
  page: Page,
  suffix: string,
  role: string,
  behavior: string,
  unitPrice: number,
  inputBehavior?: string,
): Promise<Json> {
  const product = await callApi(page, 'POST', '/inventory/products', {
    sku: `E2E-${role}-${suffix}`,
    name: `E2E ${role} ${suffix}`,
    description: `Playwright hybrid flow ${role}`,
    unitPrice,
    costPrice: unitPrice / 2,
    baseUnit: 'und',
    inventoryBehavior: behavior,
    blockOnNoStock: behavior === 'RESALE',
    isService: behavior === 'SERVICE',
    ...(inputBehavior ? { inputBehavior } : {}),
  });
  expect(product?.id).toBeTruthy();
  return product;
}

async function login(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Empresa').fill(TENANT_SLUG);
  const continueButton = page.getByRole('button', { name: 'Continuar' });
  await expect(continueButton).toBeEnabled({ timeout: 15000 });
  await continueButton.click();
  await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
  await page.locator('#password').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/reports\/dashboard/, { timeout: 30000 });
}

async function createAndPostEntry(
  page: Page,
  params: {
    kind: 'CONSUMPTION' | 'OUTPUT';
    operationKey: string;
    productId: string;
    quantity: number;
    unitCost: number;
  },
): Promise<void> {
  await page.goto('/inventory/production');
  await expect(page.getByRole('heading', { name: 'Producción' })).toBeVisible();
  await page.getByRole('button', { name: 'Nueva entrada' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByLabel('Tipo de entrada').selectOption(params.kind);
  await drawer.getByLabel('Almacén').selectOption(WAREHOUSE_ID);
  await drawer.getByLabel('Clave de operación').fill(params.operationKey);
  await drawer.getByLabel('Producto', { exact: true }).selectOption(params.productId);
  await drawer.getByLabel('Cantidad', { exact: true }).fill(String(params.quantity));
  await drawer.getByLabel('Costo de compra').fill(String(params.unitCost));
  await drawer.getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer).toBeHidden({ timeout: 20000 });

  const row = page.getByText(params.operationKey).locator('xpath=../..');
  await expect(row.getByText('Borrador')).toBeVisible({ timeout: 20000 });
  await row.getByRole('button', { name: 'Contabilizar' }).click();
  await expect(row.getByText('Contabilizada')).toBeVisible({ timeout: 20000 });
}

async function addPosProduct(page: Page, sku: string, name: string): Promise<void> {
  await page.keyboard.press('F2');
  const search = page.getByPlaceholder('Buscar producto (F2)...');
  await expect(search).toBeFocused();
  await search.fill(sku);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible({ timeout: 20000 });
  await search.press('Enter');
}

async function readPosTotal(page: Page): Promise<number> {
  const text = await page.getByRole('region', { name: 'Totales' }).innerText();
  const matches = [...text.matchAll(/Bs\.\s*([\d.]+,\d{2})/g)];
  expect(matches.length).toBeGreaterThan(0);
  const last = matches.at(-1);
  expect(last).toBeTruthy();
  return Number(last![1].replace(/\./g, '').replace(',', '.'));
}

test('flujo híbrido completo: producción, POS mixto y persistencia fiscal', async ({ page }) => {
  test.setTimeout(120000);

  const suffix = Date.now().toString().slice(-8);
  await login(page);
  WAREHOUSE_ID = await resolveDefaultWarehouseId(page);
  await ensureOpenCashSession(page);

  const input = await createProduct(page, suffix, 'INSUMO', 'INPUT', 2);
  const elaborated = await createProduct(page, suffix, 'ELABORADO', 'ELABORATED', 10);
  const service = await createProduct(page, suffix, 'SERVICIO', 'SERVICE', 5);

  await callApi(page, 'POST', `/inventory/stock/${input.id}/${WAREHOUSE_ID}/adjust`, {
    type: 'in',
    quantity: 100,
    reason: 'Stock inicial E2E',
    operationId: `e2e-${suffix}-input-stock`,
  });

  await createAndPostEntry(page, {
    kind: 'CONSUMPTION',
    operationKey: `e2e-${suffix}-consume`,
    productId: input.id,
    quantity: 10,
    unitCost: 2,
  });
  await createAndPostEntry(page, {
    kind: 'OUTPUT',
    operationKey: `e2e-${suffix}-output`,
    productId: elaborated.id,
    quantity: 10,
    unitCost: 5,
  });

  await page.goto('/pos');
  await expect(page.getByPlaceholder('Buscar producto (F2)...')).toBeVisible({ timeout: 20000 });
  await addPosProduct(page, elaborated.sku, elaborated.name);
  await addPosProduct(page, service.sku, service.name);
  const expectedTotal = await readPosTotal(page);

  await page.keyboard.press('F8');
  await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText('No hay pagos registrados')).toBeVisible();
  await page.getByRole('button', { name: 'Agregar pago' }).click();
  const editor = page.getByRole('dialog', { name: 'Editar pago 1' });
  await editor.getByRole('button', { name: 'Efectivo' }).click();
  await editor.getByLabel('Monto recibido').fill(expectedTotal.toFixed(2));
  await editor.getByRole('button', { name: 'Guardar pago' }).click();

  const saleResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/pos/quick-sale') && response.request().method() === 'POST',
    { timeout: 30000 },
  );
  await page.getByRole('button', { name: /COBRAR/ }).click();
  const saleResponse = await saleResponsePromise;
  expect(saleResponse.ok()).toBeTruthy();

  const saleBody = saleResponse.request().postDataJSON() as Json;
  expect(saleBody.items).toHaveLength(2);
  const serviceItem = saleBody.items.find((item: Json) => item.productId === service.id);
  const elaboratedItem = saleBody.items.find((item: Json) => item.productId === elaborated.id);
  expect(serviceItem?.warehouseId).toBeUndefined();
  expect(elaboratedItem?.warehouseId).toBe(WAREHOUSE_ID);

  const sale = (await saleResponse.json()) as Json;
  expect(sale.invoiceId).toBeTruthy();
  const documentId = sale.documentId ?? sale.document?.id;
  expect(documentId).toBeTruthy();
  await expect(page.getByRole('heading', { name: /Venta completada/ })).toBeVisible({
    timeout: 20000,
  });

  expect(Number(sale.total ?? sale.grandTotal)).toBeCloseTo(expectedTotal, 2);

  const stocks = (await callApi(page, 'GET', '/inventory/stock')) as Json[];
  const quantityOf = (productId: string) =>
    stocks
      .filter((stock) => stock.productId === productId && stock.warehouseId === WAREHOUSE_ID)
      .reduce((total, stock) => total + Number(stock.quantity), 0);
  expect(quantityOf(input.id)).toBe(90);
  expect(quantityOf(elaborated.id)).toBe(9);
  expect(quantityOf(service.id)).toBe(0);

  const movements = (await callApi(
    page,
    'GET',
    `/inventory/stock/movements?productId=${elaborated.id}`,
  )) as Json;
  const movementItems: Json[] = movements.items ?? movements.data ?? movements;
  expect(
    movementItems.some(
      (movement) => movement.type === 'in' && movement.referenceType === 'production_output',
    ),
  ).toBeTruthy();
  expect(
    movementItems.some(
      (movement) => movement.type === 'out' && movement.referenceType === 'sales_order',
    ),
  ).toBeTruthy();
});

test('insumos no son vendibles desde el POS', async ({ page }) => {
  test.setTimeout(60000);
  const suffix = Date.now().toString().slice(-8);
  await login(page);
  await ensureOpenCashSession(page);
  const input = await createProduct(page, suffix, 'INSUMO-BLOQ', 'INPUT', 3, 'SOLO_CONSUMO');

  await page.goto('/pos');
  await expect(page.getByPlaceholder('Buscar producto (F2)...')).toBeVisible({ timeout: 20000 });
  await page.keyboard.press('F2');
  const search = page.getByPlaceholder('Buscar producto (F2)...');
  await search.fill(input.sku);
  await expect(page.getByText('Producto no encontrado. Verifica el código o nombre.')).toBeVisible({
    timeout: 20000,
  });
});
