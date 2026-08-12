const { ipcMain } = require('electron');
const auth = require('../backend/controllers/authController');
const expenses = require('../backend/controllers/expenseController');
const debts = require('../backend/controllers/debtController');
const reports = require('../backend/controllers/reportController');

function requireUser() { const user = auth.currentUser(); if (!user) throw new Error('Please sign in first.'); return user; }
function registerIpcHandlers() {
  ipcMain.handle('session:get', () => auth.currentUser());
  ipcMain.handle('auth:login', (_, value) => auth.login(value));
  ipcMain.handle('auth:register', (_, value) => auth.register(value));
  ipcMain.handle('auth:logout', () => auth.logout());
  ipcMain.handle('groups:list', () => expenses.listGroups(requireUser()));
  ipcMain.handle('groups:create', (_, value) => expenses.createGroup(requireUser(), value));
  ipcMain.handle('expenses:add', (_, value) => expenses.addExpense(requireUser(), value));
  ipcMain.handle('expenses:list', (_, groupId) => expenses.listExpenses(requireUser(), groupId));
  ipcMain.handle('debts:get', () => debts.calculate(requireUser()));
  ipcMain.handle('payments:add', (_, value) => debts.recordPayment(requireUser(), value));
  ipcMain.handle('reports:analytics', () => reports.analytics(requireUser()));
  ipcMain.handle('dashboard:get', () => ({ user: requireUser(), groups: expenses.listGroups(requireUser()), debts: debts.calculate(requireUser()) }));
}
module.exports = { registerIpcHandlers };
