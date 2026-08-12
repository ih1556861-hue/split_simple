const crypto = require('crypto');
const { read, write } = require('../utils/fileStore');
const { listGroups } = require('./expenseController');
const { simplifyDebts } = require('../utils/debtSimplifier');

function calculate(user) {
  const groups = listGroups(user); const groupIds = new Set(groups.map((group) => group.id));
  const names = Object.fromEntries(groups.flatMap((group) => group.members.map((member) => [member.id, member.name])));
  const balances = {};
  const add = (id, amount) => { balances[id] = (balances[id] || 0) + amount; };
  read('expenses.json').filter((expense) => groupIds.has(expense.groupId)).forEach((expense) => {
    add(expense.paidById, expense.amount); expense.splits.forEach((split) => add(split.id, -split.amount));
  });
  read('payments.json').filter((payment) => groupIds.has(payment.groupId)).forEach((payment) => { add(payment.fromId, payment.amount); add(payment.toId, -payment.amount); });
  return { balances, names, settlements: simplifyDebts(balances).map((item) => ({ ...item, fromName: names[item.from] || 'Unknown', toName: names[item.to] || 'Unknown' })) };
}

function recordPayment(user, { fromId, toId, amount, groupId, date }) {
  const group = listGroups(user).find((item) => item.id === groupId);
  if (!group || !group.members.some((member) => member.id === fromId) || !group.members.some((member) => member.id === toId)) throw new Error('Select people from the same group.');
  amount = Number(amount); if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a payment amount greater than zero.');
  const payment = { id: crypto.randomUUID(), groupId, fromId, toId, amount, date: date || new Date().toISOString().slice(0, 10), createdAt: new Date().toISOString() };
  const payments = read('payments.json'); payments.push(payment); write('payments.json', payments); return payment;
}
module.exports = { calculate, recordPayment };
