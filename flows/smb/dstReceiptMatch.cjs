const receiptSubject = /recibimos tu pedido|recibimos tu solicitud de compra|pago confirmado|pago aprobado|confirmaci[oó]n de (?:tu )?(?:pedido|orden|pago|compra)|pedido confirmado/i;
function checkReceipt(order, sender, subject, body) {
  if (!/^(PE|CO|CL|MX)\d{6}-\d{8}$/.test(order)) return false;
  if (!/^(?:Customer Services Team\s*)?(?:<?customerservice@shopmail\.samsung\.com>?|Customer Services Team)$/i.test(sender.trim())) return false;
  if (!receiptSubject.test(subject)) return false;
  // CO's acknowledgement template acknowledges the submitted order, not settlement.
  if (/recibimos tu solicitud de compra/i.test(subject) &&
      (!order.startsWith('CO') || !/recibimos tu solicitud de compra/i.test(body) ||
       !/n[uú]mero de pedido/i.test(body))) return false;
  if (/pago aprobado/i.test(subject) &&
      (!order.startsWith('MX') || !/pago aprobado/i.test(body) || !/n[uú]mero de pedido/i.test(body))) return false;
  if (/OTP|verificaci[oó]n|contrase[nñ]a/i.test(subject)) return false;
  return new RegExp('(?:^|[^a-z0-9])' + order + '(?![a-z0-9])', 'i').test(body);
}
module.exports = { checkReceipt, receiptSubject };
