// Only these method-specific PE S2 submitOrder responses are non-gating.
const defects = [
  { id: 'SAM-25096', jira: 'RT-806097', mode: 'pe-pagoEfectivo', code: 601, reason: 'payment generic error', signature: 'PE_S2_PAGO_EFECTIVO_601' },
  { id: 'SAM-25097', jira: 'RT-806098', mode: 'pe-Bancapor', code: 301, reason: 'checksum error', signature: 'PE_S2_SAFETYPAY_301' },
  { id: 'SAM-25097', jira: 'RT-806098', mode: 'pe-Bancapor', code: 501, reason: 'Invalid Payment mode code', signature: 'PE_S2_SAFETYPAY_501' },
  { id: 'SAM-25097', jira: 'RT-806098', mode: 'pe-Bancapor', code: 601, reason: 'payment generic error', signature: 'PE_S2_SAFETYPAY_601' },
];

function rejectionMessage(defect, retained = false) {
  return (retained ? 'BLOCKED: ' : '') + defect.signature +
    (retained ? ' retained' : '') + ' submitOrder ' + defect.reason;
}

module.exports = { defects, rejectionMessage };
