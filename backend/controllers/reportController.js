const { read } = require('../utils/fileStore');
const { listGroups } = require('./expenseController');

function analytics(user) {
  const groups = listGroups(user); const groupIds = new Set(groups.map((group) => group.id));
  const expenses = read('expenses.json').filter((expense) => groupIds.has(expense.groupId));
  const groupNames = Object.fromEntries(groups.map((group) => [group.id, group.name]));
  const byGroup = {};
  const byMonth = {};
  expenses.forEach((expense) => {
    byGroup[groupNames[expense.groupId]] = (byGroup[groupNames[expense.groupId]] || 0) + expense.amount;
    const month = expense.date.slice(0, 7); byMonth[month] = (byMonth[month] || 0) + expense.amount;
  });
  return { total: expenses.reduce((sum, expense) => sum + expense.amount, 0), count: expenses.length, byGroup, byMonth, recent: expenses.slice(-8).reverse() };
}
module.exports = { analytics };
