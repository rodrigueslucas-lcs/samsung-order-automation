const { expect } = require('@playwright/test');

const options = {
  benefits: /exclusive benefits with a samsung account|beneficios exclusivos.*(?:samsung account|cuenta samsung)/i,
  account: /^(?:my page|mi p[aá]gina|my account|mi cuenta)$/i,
  orders: /^(?:(?:my |mis )?(?:orders|pedidos|[oó]rdenes))$/i,
  rewards: /^(?:my rewards|mis rewards|mis recompensas|samsung rewards)$/i,
  wishlist: /^(?:wish ?list|(?:mi )?lista de deseos)$/i,
  products: /^(?:my products|mis productos)$/i,
  coupons: /^(?:coupons|(?:mis )?cupones)$/i,
  subscription: /^(?:my subscriptions?|mis? suscripci(?:[oó]n|ones))$/i,
  logout: /^(?:logout|cerrar sesi[oó]n|sign out)$/i,
};

async function verifyHomeMenu(page, { profile, logout }) {
  await profile.hover();
  // Bound the checks to the account dropdown, never a footer or a page banner.
  const menu = page.locator('[role="menu"].profile-menu').filter({ has: logout, visible: true });
  await expect(menu).toBeVisible();
  for (const [name, text] of Object.entries(options)) {
    await expect(menu.getByText(text).filter({ visible: true }).first(), 'CL account menu missing ' + name)
      .toBeVisible({ timeout: 15000 });
  }
  await expect(logout).toBeVisible();
}

module.exports = { verifyHomeMenu, requiredOptions: Object.keys(options) };
