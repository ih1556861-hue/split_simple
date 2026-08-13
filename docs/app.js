/* Split Simple browser edition backed by Supabase Auth + PostgreSQL. */
const app = document.querySelector('#app');
const db = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
let currentUser = null;
let currentProfile = null;
let cache = { groups: [], expenses: [], payments: [] };

const money = value => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(Number(value || 0));
const today = () => new Date().toISOString().slice(0, 10);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const errorText = error => error?.message || 'Something went wrong. Please try again.';
const setMessage = (message, success = false) => { const node = document.querySelector('#message'); if (node) { node.textContent = message; node.style.color = success ? 'var(--good)' : 'var(--bad)'; } };
const loading = () => { app.innerHTML = '<section class="auth"><div class="auth-card"><div class="brand">Split Simple</div><p class="subtitle">Loading your secure workspace…</p></div></section>'; };
const requireOk = response => { if (response.error) throw response.error; return response.data; };
const createJoinCode = () => `SS-${Array.from(crypto.getRandomValues(new Uint32Array(2))).map(value => value.toString(36).toUpperCase()).join('').slice(0, 8).padEnd(8, '0')}`;

async function loadData() {
  const groups = requireOk(await db.from('groups').select('*').order('created_at'));
  if (!groups.length) return { groups: [], expenses: [], payments: [] };
  const groupIds = groups.map(group => group.id);
  const [members, expenses, payments] = await Promise.all([
    db.from('group_members').select('*').in('group_id', groupIds).order('created_at'),
    db.from('expenses').select('*').in('group_id', groupIds).order('expense_date'),
    db.from('payments').select('*').in('group_id', groupIds).order('payment_date')
  ]);
  const memberRows = requireOk(members);
  const expenseRows = requireOk(expenses);
  const paymentRows = requireOk(payments);
  const splits = expenseRows.length ? requireOk(await db.from('expense_splits').select('*').in('expense_id', expenseRows.map(expense => expense.id))) : [];
  return {
    groups: groups.map(group => ({ ...group, members: memberRows.filter(member => member.group_id === group.id) })),
    expenses: expenseRows.map(expense => ({ ...expense, splits: splits.filter(split => split.expense_id === expense.id) })),
    payments: paymentRows
  };
}

function authPage(register = false) {
  app.innerHTML = `<section class="auth"><div class="auth-card"><div class="brand">Split Simple</div><p class="subtitle">Shared expenses, securely synced.</p><form id="authForm">${register ? '<div class="field"><label for="name">Your name</label><input id="name" required autocomplete="name"></div>' : ''}<div class="field"><label for="email">Email address</label><input id="email" type="email" required autocomplete="email"></div><div class="field"><label for="password">Password</label><input id="password" type="password" required minlength="6" autocomplete="current-password"></div><div id="message" class="message"></div><button class="btn full">${register ? 'Create account' : 'Sign in'}</button></form><div class="notice">Your account and expenses are securely stored online and available on your other devices after you sign in.</div><p class="detail">${register ? 'Already registered?' : 'New here?'} <a href="#" id="switch">${register ? 'Sign in' : 'Create an account'}</a></p></div></section>`;
  document.querySelector('#switch').onclick = event => { event.preventDefault(); authPage(!register); };
  document.querySelector('#authForm').onsubmit = async event => {
    event.preventDefault();
    const email = document.querySelector('#email').value.trim();
    const password = document.querySelector('#password').value;
    try {
      if (register) {
        const name = document.querySelector('#name').value.trim();
        if (!name) return setMessage('Enter your name.');
        const data = requireOk(await db.auth.signUp({ email, password, options: { data: { full_name: name } } }));
        if (!data.session) return setMessage('Account created. Check your email and confirm your account, then sign in.', true);
      } else requireOk(await db.auth.signInWithPassword({ email, password }));
      render();
    } catch (error) { setMessage(errorText(error)); }
  };
}

function shell(page, content) {
  app.innerHTML = `<div class="shell"><aside class="sidebar"><div class="brand">Split Simple</div><nav class="nav">${[['dashboard', 'Dashboard'], ['groups', 'Groups'], ['expense', 'Add expense'], ['settlements', 'Settlements'], ['analytics', 'Analytics']].map(([id, label]) => `<a class="nav-link ${page === id ? 'active' : ''}" href="#${id}">${label}</a>`).join('')}</nav><div class="side-bottom"><div class="detail">Signed in as ${escapeHtml(currentProfile?.name || currentUser.email)}</div><button id="logout" class="btn danger">Log out</button></div></aside><main class="main">${content}</main></div>`;
  document.querySelector('#logout').onclick = async () => { await db.auth.signOut(); location.hash = ''; render(); };
}

function memberName(id) { return cache.groups.flatMap(group => group.members).find(member => member.id === id)?.name || 'Unknown'; }
function getGroup(id) { return cache.groups.find(group => group.id === id); }
function debtData() {
  const totals = {}; const names = {};
  cache.groups.forEach(group => group.members.forEach(member => { names[member.id] = member.name; totals[member.id] = totals[member.id] || 0; }));
  const add = (id, amount) => totals[id] = (totals[id] || 0) + Number(amount);
  cache.expenses.forEach(expense => { add(expense.paid_by_member_id, expense.amount); expense.splits.forEach(split => add(split.member_id, -split.amount)); });
  cache.payments.forEach(payment => { add(payment.from_member_id, payment.amount); add(payment.to_member_id, -payment.amount); });
  const creditors = []; const debtors = [];
  Object.entries(totals).forEach(([id, amount]) => { if (amount > .005) creditors.push({ id, amount }); if (amount < -.005) debtors.push({ id, amount: -amount }); });
  const settlements = []; let creditor = 0; let debtor = 0;
  while (creditor < creditors.length && debtor < debtors.length) { const amount = Math.min(creditors[creditor].amount, debtors[debtor].amount); settlements.push({ from: debtors[debtor].id, to: creditors[creditor].id, amount: Math.round(amount * 100) / 100 }); creditors[creditor].amount -= amount; debtors[debtor].amount -= amount; if (creditors[creditor].amount < .005) creditor++; if (debtors[debtor].amount < .005) debtor++; }
  return { totals, names, settlements };
}

function dashboard() {
  const { totals, settlements } = debtData();
  const ownMembers = cache.groups.flatMap(group => group.members).filter(member => member.profile_id === currentUser.id);
  const balance = ownMembers.reduce((sum, member) => sum + (totals[member.id] || 0), 0);
  const recent = [...cache.expenses].slice(-6).reverse();
  shell('dashboard', `<div class="topline"><div><h1>Dashboard</h1><p>Welcome back, ${escapeHtml(currentProfile?.name || '')}.</p></div><a class="btn" href="#expense">+ Add expense</a></div><div class="grid"><div class="card"><div class="stat-label">Groups</div><div class="stat">${cache.groups.length}</div></div><div class="card"><div class="stat-label">You are ${balance >= 0 ? 'owed' : 'owing'}</div><div class="stat ${balance >= 0 ? 'positive' : 'negative'}">${money(Math.abs(balance))}</div></div><div class="card"><div class="stat-label">Suggested payments</div><div class="stat">${settlements.length}</div></div></div><div class="section layout"><section class="card"><h2>Your groups</h2>${cache.groups.length ? `<ul class="list">${cache.groups.map(group => `<li class="list-item"><div><div class="title">${escapeHtml(group.name)}</div><div class="detail">${group.members.length} members</div></div><span class="badge">${group.members.length} people</span></li>`).join('')}</ul>` : '<div class="empty">No groups yet. <a href="#groups">Create your first group.</a></div>'}</section><section class="card"><h2>Recent expenses</h2>${recent.length ? `<ul class="list">${recent.map(expense => `<li class="list-item"><div><div class="title">${escapeHtml(expense.description)}</div><div class="detail">Paid by ${escapeHtml(memberName(expense.paid_by_member_id))} · ${expense.expense_date}</div></div><div class="amount">${money(expense.amount)}</div></li>`).join('')}</ul>` : '<div class="empty">No expenses recorded yet.</div>'}</section></div>`);
}

function groupPage() {
  shell('groups', `<div class="topline"><div><h1>Groups</h1><p>Create a group or join an existing one with its Group ID.</p></div></div><div class="layout"><section class="card"><form id="groupForm"><h2>New group</h2><div class="field"><label for="groupName">Group name</label><input id="groupName" required placeholder="e.g. Beach weekend"></div><div class="field"><label for="members">Members</label><input id="members" placeholder="Maya, Jordan, Alex"><div class="detail">Separate names with commas. You are added automatically.</div></div><button class="btn">Create group</button></form><div class="section"><form id="joinForm"><h2>Join a group</h2><div class="field"><label for="joinCode">Group ID</label><input id="joinCode" required placeholder="e.g. SS-ABC12345" autocomplete="off"><div class="detail">Ask the group creator to share this ID with you.</div></div><div id="message" class="message"></div><button class="btn light">Join group</button></form></div></section><section class="card"><h2>Your groups</h2>${cache.groups.length ? `<ul class="list">${cache.groups.map(group => `<li class="list-item"><div><div class="title">${escapeHtml(group.name)}</div><div class="detail">${group.members.map(member => escapeHtml(member.name)).join(', ')}</div><div class="detail">Group ID: <strong>${escapeHtml(group.join_code)}</strong> ${group.owner_id === currentUser.id ? '<button class="copy-code btn light" data-code="' + escapeHtml(group.join_code) + '">Copy</button>' : ''}</div></div><span class="badge">${group.members.length} people</span></li>`).join('')}</ul>` : '<div class="empty">Your groups will appear here.</div>'}</section></div>`);
  document.querySelector('#groupForm').onsubmit = async event => { event.preventDefault(); const name = document.querySelector('#groupName').value.trim(); const extras = [...new Set(document.querySelector('#members').value.split(',').map(item => item.trim()).filter(Boolean))]; if (!name) return setMessage('Give the group a name.'); try { const group = requireOk(await db.from('groups').insert({ name, join_code: createJoinCode(), owner_id: currentUser.id }).select().single()); const members = [{ group_id: group.id, name: currentProfile.name, profile_id: currentUser.id }, ...extras.filter(item => item !== currentProfile.name).map(name => ({ group_id: group.id, name }))]; requireOk(await db.from('group_members').insert(members)); await render(); } catch (error) { setMessage(errorText(error)); } };
  document.querySelector('#joinForm').onsubmit = async event => { event.preventDefault(); try { requireOk(await db.rpc('join_group_by_code', { p_join_code: document.querySelector('#joinCode').value.trim() })); await render(); location.hash = 'dashboard'; } catch (error) { setMessage(errorText(error)); } };
  document.querySelectorAll('.copy-code').forEach(button => button.onclick = async () => { try { await navigator.clipboard.writeText(button.dataset.code); button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy'; }, 1500); } catch { setMessage('Copy the Group ID manually.'); } });
}

function expensePage() {
  if (!cache.groups.length) { shell('expense', '<div class="topline"><div><h1>Add expense</h1><p>Record a shared cost and choose how to split it.</p></div></div><section class="card"><div class="empty">Create a <a href="#groups">group</a> before adding an expense.</div></section>'); return; }
  shell('expense', `<div class="topline"><div><h1>Add expense</h1><p>Record a shared cost and choose how to split it.</p></div></div><form class="card" id="expenseForm"><div class="row"><div class="field"><label for="group">Group</label><select id="group">${cache.groups.map(group => `<option value="${group.id}">${escapeHtml(group.name)}</option>`).join('')}</select></div><div class="field"><label for="description">Description</label><input id="description" required placeholder="e.g. Grocery run"></div></div><div class="row"><div class="field"><label for="amount">Total amount</label><input id="amount" type="number" min="0.01" step="0.01" required></div><div class="field"><label for="date">Date</label><input id="date" type="date" value="${today()}" required></div></div><div class="row"><div class="field"><label for="paidBy">Paid by</label><select id="paidBy"></select></div><div class="field"><label for="splitType">Split method</label><select id="splitType"><option value="equal">Split equally</option><option value="percentage">By percentage</option><option value="custom">Custom amounts</option></select></div></div><div class="section"><h2>Split with</h2><div id="participants"></div></div><div id="message" class="message"></div><button class="btn">Save expense</button></form>`);
  const selectedGroup = () => getGroup(document.querySelector('#group').value);
  const renderMembers = () => { const group = selectedGroup(); const type = document.querySelector('#splitType').value; const special = type !== 'equal'; document.querySelector('#paidBy').innerHTML = group.members.map(member => `<option value="${member.id}">${escapeHtml(member.name)}</option>`).join(''); document.querySelector('#participants').innerHTML = group.members.map(member => `<label class="check-row"><input class="participant" type="checkbox" value="${member.id}" checked><span>${escapeHtml(member.name)}</span>${special ? `<input class="share" data-id="${member.id}" type="number" min="0" step="0.01" placeholder="${type === 'percentage' ? 'Percentage' : 'Amount'}">` : ''}</label>`).join(''); };
  document.querySelector('#group').onchange = renderMembers; document.querySelector('#splitType').onchange = renderMembers; renderMembers();
  document.querySelector('#expenseForm').onsubmit = async event => { event.preventDefault(); const amount = Number(document.querySelector('#amount').value); const participantIds = [...document.querySelectorAll('.participant:checked')].map(node => node.value); const splitType = document.querySelector('#splitType').value; const values = Object.fromEntries([...document.querySelectorAll('.share')].map(node => [node.dataset.id, Number(node.value || 0)])); if (!amount || !participantIds.length) return setMessage('Enter an amount and select at least one participant.'); let splits; if (splitType === 'equal') { const cents = Math.round(amount * 100); const base = Math.floor(cents / participantIds.length); const remainder = cents % participantIds.length; splits = participantIds.map((member, index) => ({ member_id: member, amount: (base + (index < remainder ? 1 : 0)) / 100 })); } else if (splitType === 'percentage') { if (Math.abs(participantIds.reduce((sum, member) => sum + values[member], 0) - 100) > .01) return setMessage('Selected percentages must add up to 100.'); splits = participantIds.map(member => ({ member_id: member, amount: Math.round(amount * values[member]) / 100 })); } else { if (Math.abs(participantIds.reduce((sum, member) => sum + values[member], 0) - amount) > .01) return setMessage('Selected custom shares must add up to the total.'); splits = participantIds.map(member => ({ member_id: member, amount: values[member] })); } try { const expense = requireOk(await db.from('expenses').insert({ group_id: selectedGroup().id, description: document.querySelector('#description').value.trim() || 'Untitled expense', amount, paid_by_member_id: document.querySelector('#paidBy').value, split_type: splitType, expense_date: document.querySelector('#date').value, created_by: currentUser.id }).select().single()); requireOk(await db.from('expense_splits').insert(splits.map(split => ({ ...split, expense_id: expense.id })))); location.hash = 'dashboard'; await render(); } catch (error) { setMessage(errorText(error)); } };
}

function settlementPage() {
  const { totals, names, settlements } = debtData();
  shell('settlements', `<div class="topline"><div><h1>Settlements</h1><p>Minimal payments to square up everyone’s balances.</p></div></div><div class="layout"><section class="card"><h2>Suggested payments</h2>${settlements.length ? settlements.map(item => `<div class="transfer"><strong>${escapeHtml(names[item.from])}</strong> pays <strong>${escapeHtml(names[item.to])}</strong><div class="amount">${money(item.amount)}</div></div>`).join('') : '<div class="empty">All settled up — nice.</div>'}<div class="section"><h2>Balances</h2>${Object.entries(totals).filter(([, amount]) => Math.abs(amount) > .005).length ? `<ul class="list">${Object.entries(totals).filter(([, amount]) => Math.abs(amount) > .005).map(([id, amount]) => `<li class="list-item"><span>${escapeHtml(names[id])}</span><span class="amount ${amount >= 0 ? 'positive' : 'negative'}">${amount >= 0 ? 'is owed' : 'owes'} ${money(Math.abs(amount))}</span></li>`).join('')}</ul>` : '<div class="empty">No outstanding balances.</div>'}</div></section><form class="card" id="paymentForm"><h2>Record a payment</h2>${cache.groups.length ? `<div class="field"><label for="paymentGroup">Group</label><select id="paymentGroup">${cache.groups.map(group => `<option value="${group.id}">${escapeHtml(group.name)}</option>`).join('')}</select></div><div class="row"><div class="field"><label for="from">From</label><select id="from"></select></div><div class="field"><label for="to">To</label><select id="to"></select></div></div><div class="field"><label for="paymentAmount">Amount</label><input id="paymentAmount" type="number" min="0.01" step="0.01" required></div><div id="message" class="message"></div><button class="btn">Record payment</button>` : '<div class="empty">Create a <a href="#groups">group</a> first.</div>'}</form></div>`);
  if (!cache.groups.length) return;
  const fillMembers = () => { const group = getGroup(document.querySelector('#paymentGroup').value); const options = group.members.map(member => `<option value="${member.id}">${escapeHtml(member.name)}</option>`).join(''); document.querySelector('#from').innerHTML = options; document.querySelector('#to').innerHTML = options; if (group.members.length > 1) document.querySelector('#to').selectedIndex = 1; };
  fillMembers(); document.querySelector('#paymentGroup').onchange = fillMembers;
  document.querySelector('#paymentForm').onsubmit = async event => { event.preventDefault(); const amount = Number(document.querySelector('#paymentAmount').value); const from = document.querySelector('#from').value; const to = document.querySelector('#to').value; if (!amount || from === to) return setMessage('Choose different people and a valid amount.'); try { requireOk(await db.from('payments').insert({ group_id: document.querySelector('#paymentGroup').value, from_member_id: from, to_member_id: to, amount, payment_date: today(), created_by: currentUser.id })); await render(); } catch (error) { setMessage(errorText(error)); } };
}

function analyticsPage() {
  const byGroup = {}; const byMonth = {}; cache.expenses.forEach(expense => { const group = getGroup(expense.group_id); byGroup[group.name] = (byGroup[group.name] || 0) + Number(expense.amount); const month = expense.expense_date.slice(0, 7); byMonth[month] = (byMonth[month] || 0) + Number(expense.amount); });
  const bars = data => { const rows = Object.entries(data); if (!rows.length) return '<div class="empty">No expenses yet.</div>'; const max = Math.max(...rows.map(([, amount]) => amount)); return rows.sort((a, b) => b[1] - a[1]).map(([label, amount]) => `<div class="chart-row"><div class="detail"><span>${escapeHtml(label)}</span><strong>${money(amount)}</strong></div><div class="bar"><span style="width:${amount / max * 100}%"></span></div></div>`).join(''); };
  shell('analytics', `<div class="topline"><div><h1>Analytics</h1><p>See where your shared spending is going.</p></div></div><div class="grid"><div class="card"><div class="stat-label">Total shared spending</div><div class="stat">${money(cache.expenses.reduce((sum, expense) => sum + Number(expense.amount), 0))}</div></div><div class="card"><div class="stat-label">Expenses recorded</div><div class="stat">${cache.expenses.length}</div></div></div><div class="section layout"><section class="card"><h2>Spending by group</h2>${bars(byGroup)}</section><section class="card"><h2>Spending by month</h2>${bars(byMonth)}</section></div>`);
}

async function render() {
  loading();
  const { data: { user } } = await db.auth.getUser();
  currentUser = user;
  if (!currentUser) return authPage();
  try {
    currentProfile = requireOk(await db.from('profiles').select('*').eq('id', currentUser.id).single());
    cache = await loadData();
    const page = location.hash.slice(1) || 'dashboard';
    ({ dashboard, groups: groupPage, expense: expensePage, settlements: settlementPage, analytics: analyticsPage }[page] || dashboard)();
  } catch (error) { app.innerHTML = `<section class="auth"><div class="auth-card"><div class="brand">Split Simple</div><p class="subtitle">Database setup is needed.</p><div class="notice">${escapeHtml(errorText(error))}</div><p class="detail">Run the supplied <code>supabase/schema.sql</code> file in your Supabase SQL Editor, then refresh this page.</p><button class="btn full" id="retry">Retry</button></div></section>`; document.querySelector('#retry').onclick = render; }
}
window.addEventListener('hashchange', render);
db.auth.onAuthStateChange(() => setTimeout(render, 0));
render();
