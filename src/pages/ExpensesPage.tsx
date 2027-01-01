import React, { useMemo, useState } from 'react';
import { Plus, CreditCard } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { DEFAULT_EXPENSE_CATEGORIES } from '@/lib/db/defaults';
import { formatINR } from '@/lib/domain/money';
import { formatDateIN, parseNumberInput, todayISO } from '@/lib/utils';
import type { ExpenseCategory } from '@/types/models';
import type { PaymentMethod } from '@/lib/domain/payments';

export const ExpensesPage: React.FC = () => {
  const { db, addExpense } = useCrm();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('Rent');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [vendor, setVendor] = useState('');
  const [responsibleAdminId, setResponsibleAdminId] = useState('');
  const [remarks, setRemarks] = useState('');

  const totals = useMemo(() => {
    const today = todayISO();
    const month = today.slice(0, 7);
    const totalAll = db.expenses.reduce((s, e) => s + e.amount, 0);
    const totalMonth = db.expenses
      .filter((e) => e.expenseDate.startsWith(month))
      .reduce((s, e) => s + e.amount, 0);
    const totalToday = db.expenses
      .filter((e) => e.expenseDate === today)
      .reduce((s, e) => s + e.amount, 0);
    return { totalAll, totalMonth, totalToday };
  }, [db.expenses]);

  const resetForm = () => {
    setCategory('Rent');
    setDescription('');
    setAmount(0);
    setPaymentMethod('cash');
    setExpenseDate(todayISO());
    setVendor('');
    setResponsibleAdminId('');
    setRemarks('');
  };

  const openCreate = () => {
    resetForm();
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseDate || Number.isNaN(new Date(expenseDate).getTime())) {
      toast.error('Please select a valid expense date.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid expense amount greater than zero.');
      return;
    }
    const res = addExpense({
      category,
      description,
      amount,
      paymentMethod,
      expenseDate,
      vendor: vendor || undefined,
      responsibleAdminId: responsibleAdminId || undefined,
      remarks: remarks || undefined,
    });
    if (!res.ok) {
      toast.error(res.error || 'Could not log expense.');
      return;
    }
    toast.success(`Logged expense ${res.expense?.expenseNumber}.`);
    setModalOpen(false);
    resetForm();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Shop Expenses"
        description="Track operational expenses separately from customer payment receipts."
        actions={
          <Button variant="gold" size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" /> Record Expense
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-ink-muted">Today’s Expenses</p>
            <p className="text-xl font-semibold tabular-nums mt-1">{formatINR(totals.totalToday)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-ink-muted">This Month</p>
            <p className="text-xl font-semibold tabular-nums mt-1">{formatINR(totals.totalMonth)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-ink-muted">Total Logged</p>
            <p className="text-xl font-semibold tabular-nums mt-1">{formatINR(totals.totalAll)}</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        {db.expenses.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="w-5 h-5" />}
            title="No expenses recorded"
            description="Record rent, salary, electricity, transport, and maintenance expenses here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Expense #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5">Vendor</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {db.expenses.map((ex) => (
                  <tr key={ex.id} className="hover:bg-subtle/40">
                    <td className="px-4 py-2.5 font-medium text-brand">{ex.expenseNumber}</td>
                    <td className="px-4 py-2.5 tabular-nums">{formatDateIN(ex.expenseDate)}</td>
                    <td className="px-4 py-2.5"><Badge tone="neutral">{ex.category}</Badge></td>
                    <td className="px-4 py-2.5 font-medium">{ex.description}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">{ex.vendor || '—'}</td>
                    <td className="px-4 py-2.5 uppercase text-[11px]">{ex.paymentMethod.replace('_', ' ')}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(ex.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Shop Expense" maxWidth="max-w-lg">
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Category">
              <Select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                {DEFAULT_EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Date" required>
              <Input
                required
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
              />
            </Field>
            <Field label="Amount (₹)" required>
              <Input
                required
                type="number"
                min="0"
                step="0.01"
                value={amount || ''}
                onChange={(e) => setAmount(parseNumberInput(e.target.value))}
                placeholder="0"
              />
            </Field>
            <Field label="Payment Method">
              <Select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="cheque">Cheque</option>
              </Select>
            </Field>
          </div>
          <Field label="Description" required>
            <Input
              required
              list="expense-description-suggestions"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Monthly shop rent"
            />
            <datalist id="expense-description-suggestions">
              {Array.from(new Set(db.expenses.map((ex) => ex.description).filter(Boolean))).map(
                (d) => (
                  <option key={d} value={d} />
                )
              )}
            </datalist>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Vendor (Optional)">
              <Input value={vendor} onChange={(e) => setVendor(e.target.value)} />
            </Field>
            <Field label="Responsible Admin (Optional)">
              <Select value={responsibleAdminId} onChange={(e) => setResponsibleAdminId(e.target.value)}>
                <option value="">Not assigned</option>
                {db.admins.map((a) => (
                  <option key={a.id} value={a.id}>{a.code} — {a.displayName}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Remarks">
            <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">Save Expense</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
