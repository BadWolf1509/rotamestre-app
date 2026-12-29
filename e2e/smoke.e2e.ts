import { test, expect } from '@playwright/test';

import { e2eUrl } from './fixtures/test-fixtures';

/**
 * Smoke test - minimal test to verify Playwright can load the app
 */
test.describe('Smoke Tests', () => {
  test('should load the app homepage', async ({ page }) => {
    // Navigate to root with e2e param to skip font loading
    const response = await page.goto(e2eUrl('/'), { timeout: 30000 });

    // Should get a response
    expect(response).not.toBeNull();
    expect(response?.status()).toBeLessThan(400);

    // O status HTTP acima é a asserção que importa neste smoke. O que havia
    // aqui era `content.length > 100`, satisfeito por qualquer resposta —
    // inclusive uma página de erro servida com 200. O que prova que o app
    // MONTOU é a raiz do React ter conteúdo.
    await expect(page.locator('#root, body > div').first()).toBeVisible({
      timeout: 15000,
    });
  });

  test('should navigate to login page', async ({ page }) => {
    // Navigate to login
    const response = await page.goto(e2eUrl('/auth/login'), { timeout: 30000 });

    // Should get a response
    expect(response).not.toBeNull();
    expect(response?.status()).toBeLessThan(400);

    // No lugar de 3 s fixos e de `textContent('body')` não vazio (que valia
    // para qualquer página): o botão de entrar, que só existe no login montado.
    await expect(page.getByTestId('auth-login-submit').first()).toBeVisible({
      timeout: 15000,
    });
  });

  test('should find email input on login page', async ({ page }) => {
    await page.goto(e2eUrl('/auth/login'), { timeout: 30000 });

    // O `toBeVisible` já espera: os 3 s fixos que vinham antes eram redundantes.
    await expect(page.getByTestId('auth-login-email')).toBeVisible({
      timeout: 15000,
    });
  });

  // Conexão cortada no download do bundle: nada do app roda, e sem o script do
  // index.html (tools/scripts/recuperar-abertura.js) a tela fica em branco.
  test('recarrega sozinho quando o download do app é cortado', async ({
    page,
  }) => {
    let cortes = 1;
    await page.route('**/_expo/static/js/web/index-*.js', (rota) =>
      cortes-- > 0 ? rota.abort('connectionreset') : rota.continue()
    );

    await page.goto(e2eUrl('/auth/login'), { timeout: 30000 });

    await expect(page.getByTestId('auth-login-submit').first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('#aviso-abertura')).toBeHidden();
  });

  test('mostra aviso com botão quando o download do app segue falhando', async ({
    page,
  }) => {
    let falhar = true;
    await page.route('**/_expo/static/js/web/index-*.js', (rota) =>
      falhar ? rota.abort('connectionreset') : rota.continue()
    );

    await page.goto(e2eUrl('/auth/login'), { timeout: 30000 });
    await expect(
      page.getByText('Não foi possível abrir o Rota Mestre')
    ).toBeVisible({ timeout: 15000 });

    falhar = false;
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByTestId('auth-login-submit').first()).toBeVisible({
      timeout: 15000,
    });
  });
});
