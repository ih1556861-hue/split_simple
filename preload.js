const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('expenseApp', {
  session: () => ipcRenderer.invoke('session:get'),
  login: (credentials) => ipcRenderer.invoke('auth:login', credentials),
  register: (credentials) => ipcRenderer.invoke('auth:register', credentials),
  logout: () => ipcRenderer.invoke('auth:logout'),
  dashboard: () => ipcRenderer.invoke('dashboard:get'),
  groups: () => ipcRenderer.invoke('groups:list'),
  createGroup: (group) => ipcRenderer.invoke('groups:create', group),
  addExpense: (expense) => ipcRenderer.invoke('expenses:add', expense),
  expenses: (groupId) => ipcRenderer.invoke('expenses:list', groupId),
  settlements: () => ipcRenderer.invoke('debts:get'),
  recordPayment: (payment) => ipcRenderer.invoke('payments:add', payment),
  analytics: () => ipcRenderer.invoke('reports:analytics')
});
