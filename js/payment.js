const rupees = new Intl.NumberFormat("en-IN",{
  style:"currency",currency:"INR",maximumFractionDigits:2,minimumFractionDigits:0
});
export const paymentKeys = ["total_amount","amount_received","payment_note"];
export const maxPayment = 99999999;
export const formatMoney = value => rupees.format(value);
export const toPaise = value => Math.round(Number(value)*100);

// Empty values clear the saved amount. Null signals invalid input.
export function readPaymentAmount(value) {
  const text=value.trim();
  if (!text) return "";
  if (!/^(?:\d[\d,]*(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const amount=Number(text.replaceAll(",",""));
  return amount<=maxPayment ? amount : null;
}

export function paymentBalance(trip) {
  if (trip.total_amount==null || trip.total_amount==="") return null;
  const total=Number(trip.total_amount);
  const received=Number(trip.amount_received ?? 0);
  return {total,received,pending:Math.max(0,toPaise(total)-toPaise(received))/100};
}
