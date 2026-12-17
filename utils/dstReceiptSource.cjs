const ids = { 'SAM-24827':'CL', 'SAM-24917':'CO', 'SAM-25008':'MX', 'SAM-25100':'PE' };

function scope(id, run) {
  if (!Object.hasOwn(ids, id) || !/^\d{13}-\d+$/.test(run)) throw Error('Invalid receipt scope');
  return ids[id];
}

function priorOrder(id, run, tests) {
  const market = scope(id, run);
  const row = tests?.length === 1 && tests[0];
  if (row?.market !== market || row.zephyrId !== id || row.suite !== 'DST' ||
      row.store !== 'BASE_STORE' || row.environment !== 'S2' || row.result !== 'failed' ||
      !(row.createdInThisExecution === true || (market === 'PE' && row.confirmationValidated === true)) ||
      !new RegExp('^' + market + '\\d{6}-\\d{8}(?:_\\d+)?$').test(row.orderCode)) {
    throw Error('A single confirmed guest order and a failed receipt check are required');
  }
  return row.orderCode.split('_')[0];
}

function recipient(id, run, order, entry) {
  const market = scope(id, run);
  if (entry?.market !== market || entry.order !== order || entry.id !== id ||
      !new RegExp('^' + market.toLowerCase() + '-[a-f0-9]{20}$').test(entry.inbox)) {
    throw Error('Stored synthetic recipient does not match the order');
  }
  return entry.inbox;
}

module.exports = { scope, priorOrder, recipient };
