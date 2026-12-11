import { expect, test, type Page } from '@playwright/test';

async function login(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Empresa').fill('demo');
  const continueButton = page.getByRole('button', { name: 'Continuar' });
  await expect(continueButton).toBeEnabled({ timeout: 15000 });
  await continueButton.click();
  await page.getByLabel('Correo electrónico').fill('admin@demo.com');
  await page.locator('#password').fill('TempPass123!');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/reports\/dashboard/, { timeout: 30000 });
}

test('settings modals do not emit react-aria press warnings', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning' || message.type() === 'error') warnings.push(message.text());
  });

  await login(page);
  await page.goto('/settings');
  await expect(page.getByText('Configuración de monedas')).toBeVisible({ timeout: 20000 });
  const baseCombobox = page.getByLabel('Base').first();
  await baseCombobox.click();
  const baseOptions = page.getByRole('listbox', { name: 'Base' }).getByRole('option');
  if ((await baseOptions.count()) < 2) {
    await page.getByLabel('Agregar moneda').click();
    await page
      .getByRole('listbox', { name: 'Agregar moneda' })
      .getByRole('option', { name: /^USD ·/ })
      .click();
    await page.getByRole('button', { name: 'Seleccionar' }).last().click();
    await baseCombobox.click();
    await expect(baseOptions.nth(1)).toBeVisible({ timeout: 15000 });
  }
  await baseOptions.nth(1).click();
  await page.waitForTimeout(1000);

  expect(warnings.filter((message) => message.includes('PressResponder'))).toEqual([]);
});
