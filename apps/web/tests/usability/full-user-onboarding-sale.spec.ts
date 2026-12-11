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

async function closeOpenSessions(page: Page): Promise<void> {
  const sessions = itemsOf(await callApi(page, 'GET', '/pos/sessions'));
  const openSessions = sessions.filter((session) => session.status === 'open');
  if (!openSessions.length) return;

  const denominations = itemsOf(
    await callApi(page, 'GET', '/cash-payments/denominations?currency=USD'),
  );
  const denomination = denominations[0];
  expect(denomination?.denomValue, 'USD denomination catalog must exist').toBeTruthy();

  for (const session of openSessions) {
    await callApi(page, 'POST', `/cash-payments/sessions/${session.id}/counts`, {
      countType: 'CLOSING',
      counts: [
        {
          currency: denomination.currency,
          denomination: denomination.denomValue,
          quantity: 1,
        },
      ],
    });
    await callApi(page, 'POST', `/cash-payments/sessions/${session.id}/close`, {
      justificationNote: 'Cierre de turno previo para flujo E2E',
      countedBalances: { [denomination.currency]: Number(denomination.denomValue) },
    });
  }
}

async function createBrand(page: Page, name: string): Promise<void> {
  await page.goto('/inventory/brands');
  await expect(page.getByText(/Mostrando/)).toBeVisible({ timeout: 20000 });
  const form = page.locator('form').filter({ has: page.locator('#brand-create-name') });
  await form.locator('#brand-create-name').fill(name);
  const createButton = form.getByRole('button', { name: 'Crear' });
  await expect(createButton).toBeEnabled({ timeout: 10000 });
  await createButton.click();
  const brands = itemsOf(await callApi(page, 'GET', '/inventory/brands'));
  expect(
    brands.some((brand) => brand.name === name),
    `${name} should exist in brands`,
  ).toBeTruthy();
}

async function createCategory(page: Page, name: string): Promise<void> {
  await page.goto('/inventory/categories');
  await expect(page.getByText(/Mostrando/)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  const form = page
    .locator('form')
    .filter({ has: page.getByPlaceholder('Nombre de la categoría') });
  await form.getByLabel('Nombre', { exact: true }).fill(name);
  await form.getByRole('button', { name: 'Guardar' }).click();
  const categories = itemsOf(await callApi(page, 'GET', '/inventory/categories'));
  expect(
    categories.some((category) => category.name === name),
    `${name} should exist in categories`,
  ).toBeTruthy();
}

async function createBankAccount(page: Page, name: string): Promise<void> {
  await page.goto('/cash/bank-accounts');
  await expect(page.getByText(/Mostrando/)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '+ Crear' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByLabel('Tipo de cuenta').selectOption('BANK');
  await drawer.getByLabel('Nombre', { exact: true }).fill(name);
  await drawer.getByLabel('Banco', { exact: true }).fill('Banco E2E');
  await drawer.getByLabel('Número de cuenta', { exact: true }).fill(`E2E-${Date.now()}`);
  await drawer.getByLabel('Tipo', { exact: true }).selectOption('checking');
  await drawer.getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer).toBeHidden({ timeout: 20000 });
  const accounts = itemsOf(await callApi(page, 'GET', '/cash-payments/bank-accounts'));
  expect(
    accounts.some((account) => account.name === name),
    `${name} should exist in bank accounts`,
  ).toBeTruthy();
}

async function createPaymentMethod(page: Page, name: string, accountId: string): Promise<void> {
  await page.goto('/cash/payment-methods');
  await expect(page.getByText(/Mostrando/)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '+ Crear' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByLabel('Nombre', { exact: true }).fill(name);
  await drawer.getByLabel('Tipo', { exact: true }).selectOption('TRANSFER');
  await drawer.getByLabel('Destino al cobrar').selectOption('BANK_ACCOUNT');
  await drawer.getByLabel('Cuenta por defecto (opcional)').selectOption(accountId);
  await drawer.getByRole('button', { name: 'Guardar' }).click();
  await expect(drawer).toBeHidden({ timeout: 20000 });
  const methods = itemsOf(await callApi(page, 'GET', '/cash-payments/payment-methods'));
  expect(
    methods.some((method) => method.name === name),
    `${name} should exist in payment methods`,
  ).toBeTruthy();
}

async function createRegister(page: Page, name: string, code: string): Promise<void> {
  await page.goto('/cash/registers');
  await expect(page.getByText(/Mostrando/)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '+ Crear' }).click();
  const form = page.locator('form').filter({ has: page.getByPlaceholder('Nombre de la caja') });
  await form.getByPlaceholder('Nombre de la caja').fill(name);
  await form.getByPlaceholder('Código').fill(code);
  await form.getByPlaceholder('Ubicación').fill('Punto E2E');
  await form.locator('label').filter({ hasText: 'Activa' }).getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Guardar' }).click();
  const registers = itemsOf(await callApi(page, 'GET', '/cash-payments/registers'));
  expect(
    registers.some((register) => register.name === name),
    `${name} should exist in registers`,
  ).toBeTruthy();
}

async function openRegister(page: Page, name: string): Promise<void> {
  const row = page.getByRole('row', { name: new RegExp(name) }).first();
  await expect(row).toBeVisible({ timeout: 20000 });
  await row.getByRole('button', { name: 'Abrir turno' }).click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('heading', { name: `Revisar caja · ${name}` })).toBeVisible();
  await modal.getByLabel('Fondo inicial').fill('50');
  await modal.getByRole('button', { name: 'Asumir responsabilidad' }).click();
  await expect(modal).toBeHidden({ timeout: 20000 });
  await expect(row.getByText('Abierta', { exact: false })).toBeVisible({ timeout: 20000 });
}

async function createProductFromCatalog(
  page: Page,
  params: {
    sku: string;
    name: string;
    brand: string;
    category: string;
    price: number;
    taxId: string;
  },
): Promise<void> {
  await page.goto('/inventory/products');
  await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Crear producto' }).click();

  await page.locator('#product-sku').fill(params.sku);
  await page.locator('#product-name').fill(params.name);

  await page.locator('#product-category').fill(params.category);
  await page.getByRole('option', { name: params.category, exact: true }).click();
  await page.locator('#product-brand').fill(params.brand);
  await page.getByRole('option', { name: params.brand, exact: true }).click();

  await page.locator('#product-cost').fill('50');
  await page.locator('#product-price').fill(String(params.price));
  await page.locator('#product-tax').selectOption(params.taxId);
  await page.getByLabel('Comportamiento de inventario').selectOption('RESALE');
  await page.locator('#product-base-unit').selectOption('unidad');
  const saveResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/inventory/products') && response.request().method() === 'POST',
    { timeout: 30000 },
  );
  await page.getByRole('button', { name: 'Guardar' }).click();
  const saveResponse = await saveResponsePromise;
  expect(saveResponse.ok(), await saveResponse.text()).toBeTruthy();
  const products = itemsOf(await callApi(page, 'GET', `/inventory/products?search=${params.sku}`));
  expect(
    products.some((product) => product.sku === params.sku),
    `${params.sku} should exist in products`,
  ).toBeTruthy();
}

async function addStockFromUi(page: Page, productId: string, quantity: number): Promise<void> {
  await page.goto('/inventory/stock');
  await page.getByRole('button', { name: 'Registrar existencia' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('combobox', { name: 'Producto' }).selectOption(productId);
  await drawer.getByRole('combobox', { name: 'Almacén' }).selectOption(WAREHOUSE_ID);
  await drawer.getByRole('combobox', { name: 'Tipo' }).selectOption('in');
  await drawer.getByLabel(/Cantidad/).fill(String(quantity));
  await drawer.getByLabel(/Motivo/).fill('Stock inicial E2E');
  await drawer.getByRole('button', { name: 'Registrar ajuste' }).click();
  await expect(drawer).toBeHidden({ timeout: 20000 });
}

async function readPosTotal(page: Page): Promise<number> {
  const text = await page.getByRole('region', { name: 'Totales' }).innerText();
  const matches = [...text.matchAll(/Bs\.\s*([\d.]+,\d{2})/g)];
  expect(matches.length).toBeGreaterThan(0);
  const last = matches.at(-1);
  expect(last).toBeTruthy();
  return Number(last![1].replace(/\./g, '').replace(',', '.'));
}

async function addPosProduct(page: Page, sku: string, name: string): Promise<void> {
  await page.keyboard.press('F2');
  const search = page.getByPlaceholder('Buscar producto (F2)...');
  await expect(search).toBeFocused();
  await search.fill(sku);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible({ timeout: 20000 });
  await search.press('Enter');
}

async function findByName(page: Page, path: string, name: string): Promise<Json> {
  const rows = itemsOf(await callApi(page, 'GET', path));
  const row = rows.find((entry) => entry.name === name);
  expect(row, `${name} should exist in ${path}`).toBeTruthy();
  expect(row!.id).toBeTruthy();
  return row!;
}

test('flujo completo de usuario: altas desde UI y venta POS con el nuevo método y caja', async ({
  page,
}) => {
  test.setTimeout(240000);

  const suffix = Date.now().toString().slice(-8);
  const brandName = `E2E Marca ${suffix}`;
  const categoryName = `E2E Categoría ${suffix}`;
  const accountName = `E2E Cuenta ${suffix}`;
  const methodName = `E2E Transferencia ${suffix}`;
  const registerName = `E2E Caja ${suffix}`;
  const registerCode = `E2E${suffix}`;
  const sku = `E2E-FLOW-${suffix}`;
  const productName = `E2E Producto ${suffix}`;

  await login(page);
  WAREHOUSE_ID = await resolveDefaultWarehouseId(page);
  await closeOpenSessions(page);

  await createBrand(page, brandName);
  await createCategory(page, categoryName);
  await createBankAccount(page, accountName);
  const accountForMethod = await findByName(page, '/cash-payments/bank-accounts', accountName);
  await createPaymentMethod(page, methodName, String(accountForMethod.id));
  await createRegister(page, registerName, registerCode);
  await openRegister(page, registerName);

  const taxes = itemsOf(await callApi(page, 'GET', '/localization/taxes'));
  const generalTax = taxes.find((tax) => String(tax.name).startsWith('IVA General'));
  expect(generalTax?.id, 'IVA General tax must exist').toBeTruthy();

  await createProductFromCatalog(page, {
    sku,
    name: productName,
    brand: brandName,
    category: categoryName,
    price: 100,
    taxId: String(generalTax!.id),
  });

  const brand = await findByName(page, '/inventory/brands', brandName);
  const category = await findByName(page, '/inventory/categories', categoryName);
  const account = await findByName(page, '/cash-payments/bank-accounts', accountName);
  const method = await findByName(page, '/cash-payments/payment-methods', methodName);
  const register = await findByName(page, '/cash-payments/registers', registerName);
  const productRows = itemsOf(await callApi(page, 'GET', `/inventory/products?search=${sku}`));
  const product = productRows.find((row) => row.sku === sku);
  expect(product?.id, 'Product created from UI must exist').toBeTruthy();
  expect(String(product?.brandId)).toBe(String(brand.id));
  expect(String(product?.categoryId)).toBe(String(category.id));
  expect(account.isActive !== false).toBeTruthy();
  expect(method.isActive !== false).toBeTruthy();

  await addStockFromUi(page, String(product!.id), 10);
  const stockBefore = itemsOf(await callApi(page, 'GET', '/inventory/stock'))
    .filter((row) => row.productId === product!.id && row.warehouseId === WAREHOUSE_ID)
    .reduce((total, row) => total + Number(row.quantity), 0);
  expect(stockBefore).toBe(10);

  await page.goto('/pos');
  await expect(page.getByPlaceholder('Buscar producto (F2)...')).toBeVisible({ timeout: 20000 });
  await addPosProduct(page, sku, productName);
  const expectedTotal = await readPosTotal(page);
  expect(expectedTotal).toBeGreaterThan(100);

  await page.keyboard.press('F8');
  await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText('No hay pagos registrados')).toBeVisible();
  await page.getByRole('button', { name: 'Agregar pago' }).click();
  const editor = page.getByRole('dialog', { name: 'Editar pago 1' });
  await editor.getByRole('button', { name: methodName, exact: true }).click();
  await editor.getByLabel('Monto recibido').fill(expectedTotal.toFixed(2));
  await editor.getByRole('button', { name: 'Guardar pago' }).click();

  const saleResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes('/pos/quick-sale') && response.request().method() === 'POST',
    { timeout: 30000 },
  );
  await page.getByRole('button', { name: /COBRAR/ }).click();
  const saleResponse = await saleResponsePromise;
  expect(saleResponse.ok(), await saleResponse.text()).toBeTruthy();

  const saleBody = saleResponse.request().postDataJSON() as Json;
  expect(String(saleBody.cashRegisterId)).toBe(String(register.id));
  expect(saleBody.items).toHaveLength(1);
  expect(String(saleBody.items[0].productId)).toBe(String(product!.id));
  expect(String(saleBody.items[0].warehouseId)).toBe(WAREHOUSE_ID);
  expect(saleBody.paymentAllocations?.[0]?.paymentMethodId).toBe(String(method.id));

  const sale = (await saleResponse.json()) as Json;
  expect(sale.invoiceId).toBeTruthy();
  expect(sale.documentId ?? sale.document?.id).toBeTruthy();
  expect(Number(sale.total ?? sale.grandTotal)).toBeCloseTo(expectedTotal, 2);
  await expect(page.getByRole('heading', { name: /Venta completada/ })).toBeVisible({
    timeout: 20000,
  });

  const stockAfter = itemsOf(await callApi(page, 'GET', '/inventory/stock'))
    .filter((row) => row.productId === product!.id && row.warehouseId === WAREHOUSE_ID)
    .reduce((total, row) => total + Number(row.quantity), 0);
  expect(stockAfter).toBe(9);
});
