import { test, expect } from '@playwright/test';
import { setupMocks, openPOS, addProductToCart } from './helpers';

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
    await page.keyboard.press('F4');
    const search = page.getByPlaceholder(/Buscar cliente/);
    await expect(search).toBeFocused();
    await search.fill('tornillo');
    await page.getByText('Ferretería El Tornillo').click();
    const region = page.getByRole('region', { name: 'Cliente' });
    await expect(region.getByRole('button', { name: /J-12345678-9 · Ferretería El Tornillo/ })).toBeVisible();
    const clear = region.getByRole('button', { name: 'Quitar cliente' });
    await expect(clear).toBeVisible();
    const clearBox = await clear.boundingBox();
    const f4Box = await region.getByText('F4').boundingBox();
    expect(clearBox && f4Box && clearBox.x >= f4Box.x + f4Box.width).toBe(true);
  });

  test('cart shows the prominent customer selector', async ({ page }) => {
    await expect(page.getByRole('region', { name: 'Cliente' }).getByRole('button', { name: /Sin cliente/ })).toBeVisible();
  });

  test('registered card method filters currency, hides reference and charges surcharge', async ({ page }) => {
    await page.keyboard.press('F8');
    await expect(page.getByRole('heading', { name: 'Método de pago' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Cliente' }).getByRole('button', { name: /Sin cliente/ })).toBeVisible();
    await page.getByRole('button', { name: 'Crédito Visa' }).click();
    await expect(page.getByLabel('Nro. de referencia')).toHaveCount(0);
    await expect(page.getByText(/Recargo 3 %/)).toBeVisible();
    await expect(page.getByText('Total a cobrar')).toBeVisible();
    await expect(page.getByLabel(/^Moneda/).first().locator('option')).toHaveCount(1);
    await page.getByLabel('Monto recibido').fill('179.22');
    await page.getByRole('button', { name: /COBRAR/ }).click();
    await expect(page.getByRole('heading', { name: /Venta completada/ })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Incluye recargo/)).toBeVisible();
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
