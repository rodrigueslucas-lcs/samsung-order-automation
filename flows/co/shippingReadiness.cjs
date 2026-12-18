function shippingControlCounts(roots) {
  const counts = { deliveryRoots: roots.length };
  for (const [key, selector] of Object.entries({
    department: 'mat-select[name="regionIso"]',
    newAddress: 'input[name="addressOptionShipping"][value="NEW_ADDRESS"]',
    pickup: 'mat-select[name="pickupStoreSelect"]',
    tabs: '[role="tab"]',
    selects: 'mat-select,select',
    terms: 'input[name="termsAndCondition"]',
    progress: '[aria-busy="true"],[role="progressbar"],mat-spinner',
    alerts: '[role="alert"],mat-error',
  })) {
    const nodes = roots.flatMap(root => [...root.querySelectorAll(selector)]);
    counts[key] = {
      total: nodes.length,
      visible: nodes.filter(node => node.checkVisibility({ visibilityProperty: true }) &&
        node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0).length,
    };
  }
  return counts;
}

async function waitForCoShippingForm(delivery, diagnostics) {
  const department = delivery.locator('mat-select[name="regionIso"]');
  const newAddress = delivery.locator('input[name="addressOptionShipping"][value="NEW_ADDRESS"]');
  // One Playwright wait: parallel waits can invoke the same overlay handler twice.
  try {
    await department.or(newAddress).filter({ visible: true }).first()
      .waitFor({ state: 'visible', timeout: 30000 });
  } catch (error) {
    if (diagnostics && error.name === 'TimeoutError') {
      try {
        // One snapshot, including an absent Delivery section. Never read field values or text.
        const counts = await delivery.evaluateAll(shippingControlCounts);
        await diagnostics.attach('co-mobile-delivery-controls', {
          contentType: 'application/json', body: JSON.stringify(counts),
        });
      } catch { /* A closed page or reporter must not replace the original timeout. */ }
    }
    throw error;
  }
}
module.exports = { waitForCoShippingForm };
