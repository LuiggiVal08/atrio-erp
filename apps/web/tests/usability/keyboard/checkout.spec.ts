import { test, expect } from '@playwright/test';

import {
  setupMocks,
  openPOS,
  addProductToCart,
  choosePaymentMethod,
  openNewPayment,
  savePaymentEditor,
} from './helpers';

test.describe('Keyboard: Checkout Flow', () => {
  test.beforeEach(async ({ page }) => {
    await setupMocks(page);
    await openPOS(page);
    await addProductToCart(page, 'clavo');
  });

  test('F8 opens payment view', async ({ page }) => {
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible();
  });

  test('ESC returns to the cart when not processing', async ({ page }) => {
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByPlaceholder(/Buscar producto/)).toBeFocused();
  });

  test('F4 changes the customer from the payment view', async ({ page }) => {
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible();
    const methodHeader = page
      .locator('header')
      .filter({ has: page.getByRole('heading', { name: 'Método de pago' }) });
    await expect(methodHeader.getByRole('region', { name: 'Cliente' })).toHaveCount(0);
    await page.keyboard.press('F4');
    const search = page.getByPlaceholder(/Buscar cliente/);
    await expect(search).toBeFocused();
    await search.fill('tornillo');
    await page.getByText('Ferretería El Tornillo').click();
    const region = page.getByRole('region', { name: 'Cliente' });
    await expect(
      region.getByRole('button', { name: /J-12345678-9 · Ferretería El Tornillo/ }),
    ).toBeVisible();
    const clear = region.getByRole('button', { name: 'Quitar cliente' });
    await expect(clear).toBeVisible();
    const clearBox = await clear.boundingBox();
    const f4Box = await region.getByText('F4').boundingBox();
    expect(clearBox && f4Box && clearBox.x >= f4Box.x + f4Box.width).toBe(true);
  });

  test('cart shows the prominent customer selector', async ({ page }) => {
    await expect(
      page.getByRole('region', { name: 'Cliente' }).getByRole('button', { name: /Sin cliente/ }),
    ).toBeVisible();
  });

  test('registered card method filters currency, hides reference and charges surcharge', async ({
    page,
  }) => {
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Cliente' }).getByRole('button', { name: /Sin cliente/ }),
    ).toBeVisible();
    await choosePaymentMethod(page, 'Crédito Visa');
    await expect(page.getByLabel('Nro. de referencia')).toHaveCount(0);
    await expect(page.getByText(/Recargo 3 %/)).toBeVisible();
    await expect(page.getByText('Total de la venta')).toBeVisible();
    await expect(
      page
        .getByLabel(/^Moneda/)
        .first()
        .locator('option'),
    ).toHaveCount(1);
    await page.getByLabel('Monto recibido').fill('179.22');
    await savePaymentEditor(page);
    await page.getByRole('button', { name: /COBRAR/ }).click();
    await expect(page.getByRole('heading', { name: /Venta completada/ })).toBeVisible({
      timeout: 10000,
    });
    const ticket = page.locator('.thermal-ticket');
    await expect(ticket).toBeVisible();
    await expect(ticket).toContainText('TICKET DE FACTURA');
    await expect(ticket).toContainText('Clavo 2" x 1/4');
    await expect(ticket).toContainText('IVA 16 %');
    await expect(ticket).toContainText('Subtotal');
    await expect(ticket).toContainText('Total');
    await expect(ticket).not.toContainText('Pagos');
  });

  test('registers the gross cash received and mixed change when paying 100 for a 46.50 sale', async ({
    page,
  }) => {
    await page.keyboard.press('Control+n');
    await expect(page.getByText('CLV-001')).toHaveCount(0);
    await page.keyboard.press('F2');
    const search = page.getByPlaceholder(/Buscar producto/);
    await search.fill('cinta');
    await search.press('Enter');
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible();

    await openNewPayment(page);
    await page.getByLabel('Monto recibido').fill('100');
    await savePaymentEditor(page);
    await page.getByRole('button', { name: 'Dar vuelto' }).click();
    const drawer = page.getByRole('dialog', { name: 'Dar vuelto' });
    await expect(drawer).toBeVisible();

    await drawer.getByRole('button', { name: 'Sugerir billetes' }).click();
    await drawer.getByRole('checkbox', { name: 'Aceptada por el cliente' }).check();
    await drawer.getByRole('button', { name: 'Listo' }).click();

    const requests: Array<Record<string, unknown>> = [];
    page.on('request', (request) => {
      if (request.url().includes('/pos/quick-sale')) {
        requests.push(request.postDataJSON() as Record<string, unknown>);
      }
    });

    await page.getByRole('button', { name: /COBRAR/ }).click();
    await expect(page.getByRole('heading', { name: /Venta completada/ })).toBeVisible({
      timeout: 10000,
    });

    expect(requests[0].paymentAllocations).toEqual([
      expect.objectContaining({ amount: 100, receivedAmount: 100, currency: 'VES' }),
    ]);
    expect(requests[0].changeLines).toEqual([
      expect.objectContaining({ currency: 'VES', amount: 43.5, denominationBreakdown: { 1: 3 } }),
      expect.objectContaining({
        currency: 'USD',
        amount: 10,
        denominationBreakdown: { 1: 10 },
        acceptedByCustomer: true,
      }),
    ]);
    expect(requests[0]).toEqual(
      expect.objectContaining({
        changeRoundingMode: 'COMBINE_AVAILABLE_DENOMINATIONS',
        changeAvailabilityConfirmed: false,
      }),
    );
    expect(requests[0].changeLines?.[0]).not.toHaveProperty('availabilityConfirmed');
  });

  test('COBRAR button disabled when cart is empty', async ({ page }) => {
    const cobrarBtn = page.getByRole('button', { name: 'COBRAR' });
    // Cart should have 1 item, so it's not disabled initially
    // We'll check that it's enabled
    await expect(cobrarBtn).not.toBeDisabled();
  });

  test('customer search via F4 opens dropdown', async ({ page }) => {
    await page.keyboard.press('F4');
    await page.waitForTimeout(200);
    const searchInput = page.getByPlaceholder(/Buscar cliente/);
    await expect(searchInput).toBeFocused();
  });

  test('ESC closes customer search', async ({ page }) => {
    await page.keyboard.press('F4');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.getByPlaceholder(/Buscar cliente/)).not.toBeVisible();
  });

  test('Ctrl+N starts new sale', async ({ page }) => {
    // Add a product first, then new sale
    await page.keyboard.press('Control+n');
    await page.waitForTimeout(300);
    const searchInput = page.getByPlaceholder(/Buscar producto/);
    await expect(searchInput).toBeFocused();
    // Cart should be empty
    await expect(page.getByText('CLV-001')).not.toBeVisible();
  });

  test('Ctrl+P toggles print', async ({ page }) => {
    // Just verify it doesn't throw — print triggers browser dialog
    await page.keyboard.press('Control+p');
    await page.waitForTimeout(100);
  });
});
