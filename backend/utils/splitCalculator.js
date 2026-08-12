function calculateSplit({ amount, splitType = 'equal', participants }) {
  const total = Number(amount);
  if (!Number.isFinite(total) || total <= 0) throw new Error('Enter an expense amount greater than zero.');
  if (!Array.isArray(participants) || participants.length === 0) throw new Error('Add at least one participant.');
  const rows = participants.map((participant) => ({ ...participant, value: Number(participant.value || 0) }));
  if (splitType === 'equal') {
    const cents = Math.round(total * 100); const base = Math.floor(cents / rows.length); const remainder = cents % rows.length;
    return rows.map((row, index) => ({ ...row, amount: (base + (index < remainder ? 1 : 0)) / 100 }));
  }
  if (splitType === 'percentage') {
    const percentage = rows.reduce((sum, row) => sum + row.value, 0);
    if (Math.abs(percentage - 100) > 0.01) throw new Error('Percentages must add up to 100.');
    return rows.map((row) => ({ ...row, amount: Math.round(total * row.value) / 100 }));
  }
  const sum = rows.reduce((totalValue, row) => totalValue + row.value, 0);
  if (Math.abs(sum - total) > 0.01) throw new Error('Custom shares must add up to the expense total.');
  return rows.map((row) => ({ ...row, amount: Math.round(row.value * 100) / 100 }));
}
module.exports = { calculateSplit };
