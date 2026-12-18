const fs = require('node:fs');
const path = require('node:path');

function validate(record, config, run) {
  const id = /^PE(\d{6}-\d{8})(?:_\d+)?$/.exec(record.orderCode || '');
  if (!run || record.run !== run || record.source !== 'SAM-25095' ||
      record.environment !== 'S2' || config.environment !== 'S2' ||
      record.sku !== config.sku || record.quantity !== 1 || !(record.total > 0) ||
      !['pe-mercadoCC', 'pe-UPPMercadoCC'].includes(record.paymentMode) || record.causalOrderReadback !== true ||
      record.confirmationValidated !== true || !id ||
      !/^(?:PE)?\d{6}-\d{8}(?:_\d+)?$/i.test(record.visibleOrder || '') ||
      record.visibleOrder.toUpperCase().replace(/^PE/, '').split('_')[0] !== id[1] ||
      !/^\/pe\/.*(?:confirmation|confirmacion|checkout\/order|success)/i.test(record.confirmationPath || '')) {
    throw Error('PE_CURRENT_RUN_CONFIRMATION_MISMATCH_NO_RETRY');
  }
  return record;
}

function confirmationFile(env) {
  if (!/^[a-f0-9-]{36}$/.test(env.PE_QST_CONFIRMATION_RUN) || !env.SMB_EVIDENCE_DIR)
    throw Error('PE_CONFIRMATION_RUN_REQUIRED');
  return path.join(env.SMB_EVIDENCE_DIR, 'confirmation-' + env.PE_QST_CONFIRMATION_RUN + '.json');
}

function capture(config, proof, env = process.env) {
  if (!env.PE_QST_CONFIRMATION_RUN) return;
  const file = confirmationFile(env);
  const { orderCode, visibleOrder, confirmationPath, paymentMode, causalOrderReadback,
    confirmationValidated, sku, quantity, total } = proof;
  const record = { run: env.PE_QST_CONFIRMATION_RUN, source: 'SAM-25095', environment: config.environment,
    orderCode, visibleOrder, confirmationPath, paymentMode, causalOrderReadback, confirmationValidated, sku, quantity, total };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
}

function read(config, env = process.env) {
  const file = confirmationFile(env);
  if (!fs.existsSync(file)) throw Error('BLOCKED: PE current run has no registered card confirmation. Do not submit a second payment.');
  return validate(JSON.parse(fs.readFileSync(file, 'utf8')), config, env.PE_QST_CONFIRMATION_RUN);
}

module.exports = { capture, read, validate };
