const { expect } = require('@playwright/test');

const options = {
  benefits: /exclusive benefits with a samsung account|beneficios exclusivos.*(?:samsung account|cuenta samsung)/i,
  // Regex text locators see whitespace around the CL menu's nested span labels.
  account: /^\s*(?:my page|mi p[aá]gina|my account|mi cuenta)\s*$/i,
  orders: /^\s*(?:my |mis )?(?:orders|pedidos|[oó]rdenes)\s*$/i,
  rewards: /^\s*(?:my rewards|mis rewards|mis recompensas|samsung rewards)\s*$/i,
  wishlist: /^\s*(?:wish ?list|(?:mi )?lista de deseos)\s*$/i,
  products: /^\s*(?:my products|mis productos)\s*$/i,
  coupons: /^\s*(?:coupons|(?:mis )?cupones)\s*$/i,
  subscription: /^\s*(?:my subscriptions?|mis? suscripci(?:[oó]n|ones))\s*$/i,
  logout: /^\s*(?:logout|cerrar sesi[oó]n|sign out)\s*$/i,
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
