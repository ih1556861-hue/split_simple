function simplifyDebts(balances) {
  const creditors = []; const debtors = [];
  Object.entries(balances).forEach(([userId, balance]) => {
    if (balance > 0.005) creditors.push({ userId, amount: balance });
    if (balance < -0.005) debtors.push({ userId, amount: -balance });
  });
  const transfers = [];
  let creditorIndex = 0; let debtorIndex = 0;
  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex]; const debtor = debtors[debtorIndex];
    const amount = Math.min(creditor.amount, debtor.amount);
    transfers.push({ from: debtor.userId, to: creditor.userId, amount: Math.round(amount * 100) / 100 });
    creditor.amount -= amount; debtor.amount -= amount;
    if (creditor.amount < 0.005) creditorIndex += 1;
    if (debtor.amount < 0.005) debtorIndex += 1;
  }
  return transfers;
}
module.exports = { simplifyDebts };
