const { read } = require('./utils/fileStore');

function reportOverduePayments() {
  const overdue = read('payments.json').filter((payment) => payment.dueDate && payment.dueDate < new Date().toISOString().slice(0, 10) && !payment.paidAt);
  if (overdue.length) console.info(`${overdue.length} settlement reminder(s) are overdue.`);
}
function startScheduler() { reportOverduePayments(); return setInterval(reportOverduePayments, 24 * 60 * 60 * 1000); }
module.exports = { startScheduler };
