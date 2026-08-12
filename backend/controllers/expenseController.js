const crypto = require('crypto');
const { read, write } = require('../utils/fileStore');
const { calculateSplit } = require('../utils/splitCalculator');

function listGroups(user) {
  return read('groups.json').filter((group) => group.ownerId === user.id || group.members.some((member) => member.id === user.id));
}

function createGroup(user, { name, members = [] }) {
  name = String(name || '').trim();
  if (!name) throw new Error('Give the group a name.');
  const memberNames = [...new Set(members.map((member) => String(member).trim()).filter(Boolean))];
  const group = {
    id: crypto.randomUUID(), name, ownerId: user.id, createdAt: new Date().toISOString(),
    members: [{ id: user.id, name: user.name }, ...memberNames.filter((member) => member !== user.name).map((name) => ({ id: crypto.randomUUID(), name }))]
  };
  const groups = read('groups.json'); groups.push(group); write('groups.json', groups);
  return group;
}

function addExpense(user, input) {
  const group = listGroups(user).find((item) => item.id === input.groupId);
  if (!group) throw new Error('Choose one of your groups.');
  const participantIds = Array.isArray(input.participantIds) ? input.participantIds : [];
  const participants = group.members.filter((member) => participantIds.includes(member.id)).map((member) => ({
    ...member, value: input.values?.[member.id]
  }));
  const splits = calculateSplit({ amount: input.amount, splitType: input.splitType, participants });
  const payer = group.members.find((member) => member.id === input.paidById);
  if (!payer) throw new Error('Choose a valid person who paid.');
  const expense = {
    id: crypto.randomUUID(), groupId: group.id, description: String(input.description || '').trim() || 'Untitled expense',
    amount: Number(input.amount), paidById: payer.id, splitType: input.splitType || 'equal', splits,
    date: input.date || new Date().toISOString().slice(0, 10), createdAt: new Date().toISOString(), createdBy: user.id
  };
  const expenses = read('expenses.json'); expenses.push(expense); write('expenses.json', expenses);
  return expense;
}

function listExpenses(user, groupId) {
  const groups = listGroups(user); const names = Object.fromEntries(groups.flatMap((group) => group.members.map((member) => [member.id, member.name])));
  return read('expenses.json').filter((expense) => !groupId || expense.groupId === groupId).filter((expense) => groups.some((group) => group.id === expense.groupId)).map((expense) => ({ ...expense, paidByName: names[expense.paidById] || 'Unknown' }));
}
module.exports = { listGroups, createGroup, addExpense, listExpenses };
