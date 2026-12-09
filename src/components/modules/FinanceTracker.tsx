import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownRight, ArrowUpRight, Plus, Trash2, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createTransaction, deleteTransaction } from '../../db/actions';
import { db } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';

const BUDGET_CATEGORIES = ['Food', 'Housing', 'Subscriptions', 'Academics', 'Savings', 'Travel', 'Income', 'Other'];

export function FinanceTracker() {
  const { showToast } = useAppStore();
  const transactions =
    useLiveQuery(
      () => db.transactions.filter((t) => !t.deletedAt).reverse().sortBy('date'),
      []
    ) ?? [];

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [budgetCategory, setBudgetCategory] = useState('Food');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    const byCat = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.type === 'income') {
        income += tx.amount;
      } else {
        expense += tx.amount;
        byCat.set(tx.budgetCategory, (byCat.get(tx.budgetCategory) ?? 0) + tx.amount);
      }
    }

    return {
      income,
      expense,
      net: income - expense,
      byCat: Array.from(byCat.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [transactions]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !Number.isFinite(num) || num <= 0) return;
    await createTransaction({
      title: title.trim(),
      amount: num,
      type,
      budgetCategory,
      date,
    });
    setTitle('');
    setAmount('');
    showToast('Transaction recorded');
  };

  return (
    <section className="bg-white border border-[#E6E0D6] rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-[#4A7856]" />
          <h2 className="text-sm font-semibold text-[#1C1917]">Finance &amp; Budget Ledger</h2>
        </div>

        <div className="flex flex-wrap gap-4 text-xs">
          <div className="px-3 py-1.5 rounded-xl bg-[#4A7856]/10 text-[#4A7856] font-mono-num font-semibold">
            Income: ${totals.income.toFixed(2)}
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#A94D4D]/10 text-[#A94D4D] font-mono-num font-semibold">
            Outflow: ${totals.expense.toFixed(2)}
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#1C1917] text-white font-mono-num font-semibold">
            Net: ${totals.net.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Add Transaction */}
      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-7 gap-2">
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Description..."
          className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs outline-none focus:border-[#B85D38]"
        />
        <input
          required
          type="number"
          step="0.01"
          min="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount ($)"
          className="px-3 py-2 rounded-xl border border-[#E6E0D6] text-xs font-mono-num outline-none"
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value as 'income' | 'expense')}
          className="px-2.5 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
        >
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <select
          value={budgetCategory}
          onChange={(e) => setBudgetCategory(e.target.value)}
          className="px-2.5 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
        >
          {BUDGET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-2.5 py-2 rounded-xl border border-[#E6E0D6] text-xs bg-white"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-[#1C1917] text-white text-xs font-medium hover:bg-[#322E2A]"
        >
          <Plus className="w-3.5 h-3.5" />
          Log
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Category Spend Breakdown */}
        <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6E0D6] space-y-2.5">
          <h3 className="text-xs font-semibold text-[#1C1917]">Outflow by Category</h3>
          {totals.byCat.length === 0 ? (
            <p className="text-xs text-[#8A8279]">No expenses recorded.</p>
          ) : (
            totals.byCat.map(([cat, amt]) => {
              const pct = totals.expense > 0 ? Math.round((amt / totals.expense) * 100) : 0;
              return (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#57534E] font-medium">{cat}</span>
                    <span className="font-mono-num text-[#1C1917]">${amt.toFixed(0)} ({pct}%)</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#EAE4DC] overflow-hidden">
                    <div className="h-full bg-[#4A7856]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Recent Transactions */}
        <div className="lg:col-span-2 space-y-1.5 max-h-60 overflow-y-auto">
          {transactions.map((tx) => (
            <div
              key={tx.id}
              className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {tx.type === 'income' ? (
                  <ArrowUpRight className="w-4 h-4 text-[#4A7856] shrink-0" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 text-[#A94D4D] shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-medium text-[#1C1917] truncate">{tx.title}</div>
                  <div className="text-[10px] text-[#8A8279] font-mono-num">
                    {tx.date} · {tx.budgetCategory}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`font-mono-num font-semibold ${
                    tx.type === 'income' ? 'text-[#4A7856]' : 'text-[#1C1917]'
                  }`}
                >
                  {tx.type === 'income' ? '+' : '-'}${tx.amount.toFixed(2)}
                </span>
                <button
                  onClick={() => deleteTransaction(tx.id)}
                  title="Delete transaction"
                  className="p-1 rounded text-[#8A8279] hover:text-[#A94D4D]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
