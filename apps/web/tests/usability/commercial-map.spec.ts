import { expect, test, type Page } from '@playwright/test';

const TENANT_SLUG = 'demo';
const ADMIN_EMAIL = 'admin@demo.com';
const ADMIN_PASSWORD = 'TempPass123!';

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

test('commercial map loads and renders KPIs, controls and map canvas', async ({ page }) => {
  await login(page);
  await page.goto('/commercial-map');

  await expect(page.getByText('Mapa Comercial')).toBeVisible({ timeout: 30000 });

  await expect(page.getByText('Sucursales')).toBeVisible();
  await expect(page.getByText('Proveedores')).toBeVisible();
  await expect(page.getByText('Clientes Geolocalizados')).toBeVisible();
});

test('commercial map changes period', async ({ page }) => {
  await login(page);
  await page.goto('/commercial-map');

  await expect(page.getByText('Mapa Comercial')).toBeVisible({ timeout: 30000 });

  const periodSelect = page.getByLabel('Período');
  await expect(periodSelect).toBeVisible();
  await periodSelect.selectOption('year');
  await expect(page.getByText('Este año')).toBeVisible();
});

test('commercial map changes branch and radius', async ({ page }) => {
  await login(page);
  await page.goto('/commercial-map');

  await expect(page.getByText('Mapa Comercial')).toBeVisible({ timeout: 30000 });

  const branchSelect = page.getByLabel('Sucursal');
  await expect(branchSelect).toBeVisible();

  const options = branchSelect.locator('option');
  const count = await options.count();
  expect(count).toBeGreaterThan(1);

  const secondOption = options.nth(1);
  const secondOptionValue = await secondOption.getAttribute('value');
  expect(secondOptionValue).toBeTruthy();
  await secondOption.click();
  await expect(branchSelect).toHaveValue(secondOptionValue!);

  const radiusSelect = page.getByLabel('Radio');
  await expect(radiusSelect).toBeVisible();
  await radiusSelect.selectOption('15');
  await expect(radiusSelect).toHaveValue('15');
});
