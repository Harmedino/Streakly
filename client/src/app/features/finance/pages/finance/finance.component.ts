import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  Account,
  IncomeSource,
  Budget,
  RecurringTransaction,
  SavingsContribution,
  SavingsGoal,
  Transaction,
} from '../../../../core/models/life';
import { LifeService, upsert } from '../../../../core/services/life';
import {
  monthEnd,
  monthShift,
  monthStart,
  prettyDate,
  validDate,
  weekStart,
} from '../../../../core/utils/dates';
import {
  cashPosition,
  accountBalance,
  allocateIncome,
  fundingOptions,
  incomeSources,
  incomeSourceKey,
  incomeCatalog,
  isSourceCredit,
  paymentSourceId,
  normalizeIncomeSources,
  csvReport,
  dueRecurring,
  financeTotals,
  groupMoney,
  money,
  monthlyTrend,
  naira,
  reserved,
  savingsProgress,
  signedMoney,
  sum,
} from '../../../../core/utils/finance';
import { ConfirmDialog } from '../../../../shared/components/dialog/index';
import {
  EntryForm,
  FormField,
  FormValues,
} from '../../../../shared/components/entry-form/entry-form.component';
import { Icon } from '../../../../shared/components/icon/icon.component';
import { EmptyState, Progress } from '../../../../shared/components/ui/index';
import { MoneyCount } from '../../../../shared/money-count.directive';
import { downloadFile } from '../../../../shared/download';
import { FinancialExtras } from '../../components/financial-extras/financial-extras.component';
type Mode =
  | 'movement'
  | 'source'
  | 'income'
  | 'expense'
  | 'transfer'
  | 'account'
  | 'budget'
  | 'savings'
  | 'contribution'
  | 'recurring';
interface Editor {
  mode: Mode;
  id: string;
  title: string;
  fields: FormField[];
  values: FormValues;
  revision: number;
}
const field = (
  key: string,
  label: string,
  type: FormField['type'] = 'text',
  required = true,
  extra: Partial<FormField> = {},
): FormField => ({ key, label, type, required, ...extra });
@Component({
  selector: 'app-finance',
  imports: [
    NgTemplateOutlet,
    MoneyCount,
    FinancialExtras,
    FormsModule,
    EntryForm,
    ConfirmDialog,
    Icon,
    EmptyState,
    Progress,
  ],
  templateUrl: './finance.component.html',
  styleUrl: './finance.component.scss',
})
export class Finance {
  life = inject(LifeService);
  tracker = this.life.tracker;
  route = inject(ActivatedRoute);
  tab = signal(this.route.snapshot.queryParamMap.get('tab') || 'Overview');
  tabNames: Record<string, string> = {
    Income: 'Income Sources',
    Salary: 'Payment Allocations',
    Reports: 'Analytics',
    Budgets: 'Budgets & Targets',
  };
  selectedSource = signal('');
  deletingSource = signal<IncomeSource | null>(null);
  detailSpan = signal('all');
  detailFrom = signal('');
  detailTo = signal('');
  sourceIcons = ['wallet', 'briefcase', 'chart', 'target', 'book', 'leaf'];
  catalog = computed(() => incomeCatalog(this.life.data()));
  tabs = [
    'Overview',
    'Income',
    'Transactions',
    'Expenses',
    'Budgets',
    'Savings',
    'Accounts',
    'Reports',
    'Salary',
    'Targets',
  ];
  month = signal(this.tracker.today().slice(0, 7));
  search = signal('');
  category = signal('');
  from = signal('');
  to = signal('');
  editor = signal<Editor | null>(null);
  deleting = signal<{
    section: Parameters<LifeService['remove']>[0];
    id: string;
    title: string;
  } | null>(null);
  posting = signal(false);
  visualCue(kind: Transaction['kind'] | 'savings', category = '') {
    const key = category.trim().toLowerCase();
    if (kind === 'transfer') return { icon: 'transfer', tone: 'blue' };
    if (kind === 'savings') return { icon: 'savings', tone: 'violet' };
    if (kind === 'income') {
      if (/salary|freelanc/.test(key)) return { icon: 'briefcase', tone: 'green' };
      if (/nysc/.test(key)) return { icon: 'education', tone: 'sky' };
      if (/exchange|forex|dollar gain/.test(key)) return { icon: 'exchange', tone: 'teal' };
      return { icon: 'incoming', tone: 'green' };
    }
    if (/food|grocer|feeding|dining|meal/.test(key)) return { icon: 'food', tone: 'amber' };
    if (/transport|fuel|commut/.test(key)) return { icon: 'transport', tone: 'blue' };
    if (/\bdata\b|airtime|internet/.test(key)) return { icon: 'data', tone: 'sky' };
    if (/subscription|chatgpt|kling/.test(key)) return { icon: 'subscriptions', tone: 'violet' };
    if (/family|gift/.test(key)) return { icon: 'sprout', tone: 'rose' };
    if (/health|medic/.test(key)) return { icon: 'health', tone: 'rose' };
    if (/nysc|educat|school/.test(key)) return { icon: 'education', tone: 'teal' };
    if (/earpiece|headphone/.test(key)) return { icon: 'earpiece', tone: 'teal' };
    if (/shopping|cloth|gadgets/.test(key)) return { icon: 'shopping', tone: 'teal' };
    if (/entertainment|outing/.test(key)) return { icon: 'entertainment', tone: 'violet' };
    if (/betting/.test(key)) return { icon: 'betting', tone: 'rose' };
    return { icon: 'expense', tone: 'red' };
  }
  movementAmount(t: Transaction) {
    const marker = t.kind === 'expense' ? '−' : t.kind === 'income' ? '+' : '';
    return marker + this.cash(t.amount);
  }
  unit() {
    return this.tracker.data().preferences.currency &&
      this.tracker.data().preferences.currency !== 'NGN'
      ? this.tracker.data().preferences.currency
      : '₦';
  }
  cash = (amount: number) => naira(amount, this.tracker.data().preferences.currency);
  pretty = prettyDate;
  Math = Math;
  sum = sum;
  position = computed(() => cashPosition(this.life.data(), this.tracker.today()));
  year = computed(() => this.month().slice(0, 4));
  annual = computed(() => {
    const rows = monthlyTrend(this.life.data(), this.year() + '-12', 12);
    return {
      rows,
      total: financeTotals(this.life.data(), this.year() + '-01-01', this.year() + '-12-31'),
      max: Math.max(1, ...rows.flatMap((r) => [r.income, r.expenses])),
    };
  });
  start = computed(() => this.month() + '-01');
  end = computed(() => {
    const end = monthEnd(this.start());
    return end < this.tracker.today() ? end : this.tracker.today();
  });
  totals = computed(() => financeTotals(this.life.data(), this.start(), this.end()));
  previous = computed(() => {
    const start = monthShift(this.start(), -1);
    return financeTotals(this.life.data(), start, monthEnd(start));
  });
  trend = computed(() => monthlyTrend(this.life.data(), this.month()));
  chartMax = computed(() => Math.max(1, ...this.trend().flatMap((m) => [m.income, m.expenses])));
  monthRecords = computed(() =>
    this.life.data().transactions.filter((t) => t.date >= this.start() && t.date <= this.end()),
  );
  expenses = computed(() => groupMoney(this.monthRecords(), 'expense'));
  sourceCards = computed(() => incomeSources(this.life.data(), this.tracker.today()));
  bettingNet = computed(() => {
    const life = this.life.data();
    const source = this.activeSource();
    if (!source) return 0;
    const inflow = sum(
      source.payments
        .filter((t) => t.betting === 'win' || t.betting === 'refund')
        .map((t) => t.amount),
    );
    const stakes = new Set(
      life.transactions
        .filter((t) => t.betting === 'stake' || t.betting === 'lost')
        .map((t) => t.id),
    );
    return (
      inflow -
      sum(
        (this.sourceHistory().get(source.id) ?? [])
          .filter((row) => stakes.has(row.id))
          .map((row) => row.amount),
      )
    );
  });
  activeSource = computed(() =>
    this.sourceCards().find((source) => source.id === this.selectedSource()),
  );
  detail = computed(() => {
    const source = this.activeSource();
    const today = this.tracker.today();
    const span = this.detailSpan();
    const from =
      span === 'custom'
        ? this.detailFrom()
        : span === 'day'
          ? today
          : span === 'week'
            ? weekStart(today)
            : span === 'month'
              ? monthStart(today)
              : span === 'year'
                ? today.slice(0, 4) + '-01-01'
                : '';
    const to = span === 'custom' ? this.detailTo() || today : today;
    const entries = [
      ...(source?.payments ?? []).map((payment) => ({
        id: payment.id,
        date: payment.date,
        title: payment.description || 'Income received',
        category: payment.category,
        amount: payment.amount,
        type: payment.sourceTransferToId ? 'transfer in' : 'income',
      })),
      ...(this.sourceHistory().get(source?.id ?? '') ?? []),
    ]
      .filter((entry) => entry.date >= from && entry.date <= to)
      .sort((a, b) => b.date.localeCompare(a.date));
    const monthly = new Map<string, { month: string; income: number; expense: number }>();
    const categories = new Map<string, number>();
    for (const entry of entries) {
      const month = entry.date.slice(0, 7);
      const bucket = monthly.get(month) ?? { month, income: 0, expense: 0 };
      if (entry.type === 'income') bucket.income += entry.amount;
      if (entry.type === 'expense') {
        bucket.expense += entry.amount;
        categories.set(entry.category, (categories.get(entry.category) ?? 0) + entry.amount);
      }
      monthly.set(month, bucket);
    }
    const amount = (type: string) =>
      sum(entries.filter((entry) => entry.type === type).map((entry) => entry.amount));
    return {
      entries,
      received: amount('income'),
      spent: amount('expense'),
      saved: amount('savings'),
      monthly: [...monthly.values()],
      categories: [...categories.entries()].sort((a, b) => b[1] - a[1]),
    };
  });
  sourceHistory = computed(() => {
    const life = this.life.data();
    const ids = new Map(
      life.transactions
        .filter(isSourceCredit)
        .map((t) => [t.id, paymentSourceId(t, this.catalog())!]),
    );
    const history = new Map<
      string,
      {
        date: string;
        title: string;
        category: string;
        amount: number;
        id: string;
        type: 'expense' | 'savings' | 'transfer out';
      }[]
    >();
    const rows = [
      ...life.transactions
        .filter((t) => t.kind === 'expense')
        .map((t) => ({ ...t, title: t.description || t.category, type: 'expense' as const })),
      ...life.transactions
        .filter((t) => !!t.sourceTransferToId)
        .map((t) => ({
          ...t,
          title: t.description || 'Transfer out',
          type: 'transfer out' as const,
        })),
      ...life.contributions.map((c) => ({
        ...c,
        title: life.savingsGoals.find((g) => g.id === c.goalId)?.name || 'Savings',
        type: 'savings' as const,
        category: 'Savings',
      })),
    ]
      .filter((row) => row.date <= this.tracker.today())
      .sort((a, b) => b.date.localeCompare(a.date));
    for (const row of rows) {
      const totals = new Map<string, number>();
      for (const split of row.funding ?? []) {
        const key = ids.get(split.incomeId);
        if (key) totals.set(key, (totals.get(key) ?? 0) + split.amount);
      }
      for (const [key, amount] of totals) {
        const items = history.get(key) ?? [];
        items.push({
          date: row.date,
          title: row.title,
          category: row.category,
          amount,
          id: row.id,
          type: row.type,
        });
        history.set(key, items);
      }
    }
    return history;
  });
  sources = computed(() => groupMoney(this.monthRecords(), 'income', 'source'));
  transactionScope = computed(() => {
    const from = this.from() || this.start();
    const to = this.to() || this.end();
    return this.life
      .data()
      .transactions.filter(
        (record) =>
          (this.tab() !== 'Expenses' || record.kind === 'expense') &&
          record.date >= from &&
          record.date <= to,
      );
  });
  transactionCategories = computed(() =>
    [...new Set(this.transactionScope().map((record) => record.category))].sort((a, b) =>
      a.localeCompare(b),
    ),
  );
  records = computed(() => {
    const search = this.search().trim().toLowerCase();
    return this.transactionScope()
      .filter(
        (record) =>
          (!this.category() || record.category === this.category()) &&
          [record.description, record.source, record.category]
            .join(' ')
            .toLowerCase()
            .includes(search),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  });
  visibleTotals = computed(() => {
    const rows = this.records();
    const income = sum(
      rows.filter((record) => record.kind === 'income').map((record) => record.amount),
    );
    const expenses = sum(
      rows.filter((record) => record.kind === 'expense').map((record) => record.amount),
    );
    return { income, expenses, net: income - expenses };
  });
  overall = computed(() =>
    this.life.data().budgets.find((b) => b.month === this.month() && !b.category),
  );
  budgets = computed(() => this.life.data().budgets.filter((b) => b.month === this.month()));
  schedules = computed(() =>
    this.life
      .data()
      .recurring.filter((r) =>
        this.tab() !== 'Expenses' ? r.kind === 'income' : r.kind === 'expense',
      ),
  );
  due = computed(() =>
    this.life
      .data()
      .recurring.flatMap((rule) =>
        dueRecurring(rule, this.tracker.today()).map((date) => ({ rule, date })),
      ),
  );
  highest = computed(() =>
    this.monthRecords()
      .filter((t) => t.kind === 'expense')
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5),
  );
  recent = computed(() =>
    this.monthRecords()
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6),
  );
  periodTotals = computed(() => {
    const now = this.tracker.today(),
      d = this.life.data();
    return [
      { label: 'Today', ...financeTotals(d, now, now) },
      { label: 'This week', ...financeTotals(d, weekStart(now), now) },
      { label: 'This month', ...financeTotals(d, monthStart(now), now) },
      { label: 'This year', ...financeTotals(d, now.slice(0, 4) + '-01-01', now) },
    ];
  });
  isRecurringExpense = (t: Transaction) => t.kind === 'expense' && !!t.recurringId;
  transactionAmount = (t: Transaction) => t.amount;
  hasBetting = (row: Transaction) => !!row.betting;
  isTransfer = (t: Transaction) => t.kind === 'transfer' && !t.sourceTransferToId;
  dueDescription() {
    return this.due()
      .map(
        (d) => d.date + ' ' + (d.rule.source || d.rule.category) + ' ' + this.cash(d.rule.amount),
      )
      .join('; ');
  }
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const action = params.get('action');
      if (['income', 'expense', 'transfer'].includes(action ?? '')) this.open(action as Mode);
    });
  }
  changeMonth(value: string) {
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value) && validDate(value + '-01')) this.month.set(value);
  }
  accountName(id: string) {
    return this.life.data().accounts.find((a) => a.id === id)?.name || 'Unassigned';
  }
  balance(a: Account) {
    return accountBalance(this.life.data(), a, this.end());
  }
  held(a: Account) {
    return reserved(this.life.data(), a.id, this.end());
  }
  saved(id: string) {
    return savingsProgress(this.life.data(), id, this.end());
  }
  used(b: Budget) {
    return sum(
      this.monthRecords()
        .filter((t) => t.kind === 'expense' && (!b.category || t.category === b.category))
        .map((t) => t.amount),
    );
  }
  percent(value: number, target: number) {
    return target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  }
  export() {
    downloadFile(
      csvReport(
        this.records(),
        this.life.data().accounts,
        this.tracker.data().preferences.currency,
      ),
      'streakly-finance-' + this.month() + '.csv',
      'text/csv;charset=utf-8',
    );
  }
  setAmount(plan: { id: string; name: string; deadline: string }) {
    this.open('savings', { ...plan, target: 0 });
  }
  open(
    mode: Mode,
    record?:
      | Account
      | IncomeSource
      | Transaction
      | Budget
      | SavingsGoal
      | SavingsContribution
      | RecurringTransaction,
    goalId = '',
    source = '',
  ) {
    this.life.error.set('');
    const r = record as unknown as FormValues | undefined;
    const values: FormValues = {};
    if (r)
      for (const [key, value] of Object.entries(r))
        if (['string', 'number', 'boolean'].includes(typeof value)) values[key] = value;
    const eligibleAccounts = this.life
      .data()
      .accounts.filter((a) => mode === 'transfer' || a.type !== 'receivable');
    const accounts = [
      { value: '', label: 'Unassigned · excluded from account balances' },
      ...eligibleAccounts.map((a) => ({
        value: a.id,
        label: a.type === 'receivable' ? a.name + ' · Money owed' : a.name,
      })),
    ];
    const base = mode === 'income' || mode === 'expense';
    let fields: FormField[] = [];
    if (base || mode === 'transfer' || mode === 'recurring') {
      values['amount'] = r ? Number(r['amount']) / 100 : '';
      values['date'] ??= this.tracker.today();
      values['category'] ??=
        mode === 'income' || (mode === 'recurring' && this.tab() !== 'Expenses')
          ? 'Other Income'
          : 'Food';
      values['accountId'] ??= eligibleAccounts.length === 1 ? eligibleAccounts[0].id : '';
      values['toAccountId'] ??= '';
      fields = [
        field('amount', 'Amount (' + this.unit() + ')', 'number', true, {
          min: 0.01,
          step: '0.01',
        }),
        field(
          mode === 'recurring' ? 'startDate' : 'date',
          mode === 'recurring' ? 'First monthly due date' : 'Transaction date',
          'date',
          true,
          mode === 'recurring' ? {} : { max: this.tracker.today() },
        ),
      ];
      if (mode === 'recurring') {
        values['kind'] ??= this.tab() === 'Expenses' ? 'expense' : 'income';
        values['startDate'] ??= this.tracker.today();
        values['active'] ??= true;
        fields.push(
          field('kind', 'Record type', 'select', true, {
            options: [
              { value: 'income', label: 'Income' },
              { value: 'expense', label: 'Expense' },
            ],
          }),
        );
      }
      if (mode !== 'transfer') {
        fields.push(
          field(
            'source',
            mode === 'income' ? 'Income source' : 'Source / merchant',
            'text',
            mode === 'income',
            mode === 'income'
              ? {
                  maxLength: 120,
                  suggestions: incomeSources(this.life.data(), this.tracker.today()).map(
                    (s) => s.name,
                  ),
                  hint: 'Choose an existing source or type a new name.',
                }
              : {},
          ),
          field('category', 'Category', 'text', true, {
            maxLength: 60,
            hint:
              'Use an existing category or type your own. ' +
              (mode === 'income'
                ? [...new Set([...this.life.data().incomeCategories, 'Content creation', 'AI UGC'])]
                : [
                    ...new Set([
                      ...this.life.data().expenseCategories,
                      'Groceries',
                      'Household',
                      'Internet',
                      'Content creation',
                      'AI UGC',
                    ]),
                  ]
              ).join(' · '),
          }),
        );
      }
      if (mode === 'transfer' || eligibleAccounts.length)
        fields.push(
          field(
            'accountId',
            mode === 'transfer' ? 'From account' : 'Payment account',
            'select',
            mode === 'transfer',
            { options: mode === 'transfer' ? accounts.slice(1) : accounts },
          ),
        );
      if (mode === 'transfer')
        fields.push(
          field('toAccountId', 'To account', 'select', true, { options: accounts.slice(1) }),
        );
      fields.push(
        field('description', 'Description / notes', 'textarea', false, { maxLength: 1000 }),
      );
      if (base)
        fields.push(
          field('estimated', 'Estimated amount', 'checkbox', false, {
            hint: 'For money already received or spent. Edit the amount when you know the exact figure.',
          }),
        );
      if (base && !record)
        fields.push(
          field('recurring', 'Repeat monthly after this record', 'checkbox', false, {
            hint: 'Future occurrences are only recorded when you review and confirm due records.',
          }),
        );
      if (mode === 'recurring')
        fields.push(field('active', 'Active monthly schedule', 'checkbox', false));
    }
    if (mode === 'account') {
      values['openingBalance'] = r ? Number(r['openingBalance']) / 100 : 0;
      values['openingDate'] ??= monthStart(this.tracker.today());
      values['type'] ??= 'bank';
      fields = [
        field('name', 'Account name'),
        field('type', 'Account type', 'select', true, {
          options: [
            { value: 'bank', label: 'Bank account' },
            { value: 'cash', label: 'Cash' },
            { value: 'savings', label: 'Savings account' },
            { value: 'wallet', label: 'Mobile wallet' },
            ...(!r || r['type'] === 'receivable'
              ? [{ value: 'receivable', label: 'Money owed to me' }]
              : []),
          ],
        }),
        field('openingBalance', 'Opening balance (' + this.unit() + ')', 'number', true, {
          step: '0.01',
          hint: 'For money owed, enter the principal already outstanding. Use zero for a new loan you will record as a transfer.',
        }),
        field('openingDate', 'Opening balance date', 'date', true, { max: this.tracker.today() }),
      ];
    }
    if (mode === 'budget') {
      values['month'] ??= this.month();
      values['category'] ??= '';
      values['amount'] = r ? Number(r['amount']) / 100 : '';
      fields = [
        field('month', 'Budget month', 'month'),
        field('category', 'Category · leave blank for overall budget', 'text', false, {
          maxLength: 60,
        }),
        field('amount', 'Monthly budget (' + this.unit() + ')', 'number', true, {
          min: 0.01,
          step: '.01',
        }),
      ];
    }
    if (mode === 'savings') {
      values['target'] = r ? Number(r['target']) / 100 : '';
      fields = [
        field('name', 'Savings goal name'),
        field('target', 'Target amount (' + this.unit() + ')', 'number', true, {
          min: 0.01,
          step: '.01',
        }),
        field('deadline', 'Target date', 'date', false),
      ];
    }
    if (mode === 'contribution') {
      values['goalId'] ??= goalId;
      values['amount'] = r ? Math.abs(Number(r['amount'])) / 100 : '';
      values['direction'] = r && Number(r['amount']) < 0 ? 'withdraw' : 'add';
      values['date'] ??= this.tracker.today();
      values['accountId'] ??= eligibleAccounts[0]?.id ?? '';
      fields = [
        field('goalId', 'Savings goal', 'select', true, {
          options: this.life.data().savingsGoals.map((g) => ({ value: g.id, label: g.name })),
        }),
        field('direction', 'Allocation type', 'select', true, {
          options: [
            { value: 'add', label: 'Add to savings' },
            { value: 'withdraw', label: 'Withdraw / release savings' },
          ],
        }),
        field('amount', 'Amount (' + this.unit() + ')', 'number', true, { min: 0.01, step: '.01' }),
        field('accountId', 'Account holding the money', 'select', true, {
          options: accounts.slice(1),
        }),
        field('date', 'Contribution date', 'date', true, { max: this.tracker.today() }),
        field('note', 'Note', 'textarea', false, {
          maxLength: 1000,
          hint: 'This earmarks existing funds; it does not move money or create income/expenses. Use Accounts to physically transfer funds.',
        }),
      ];
    }
    if (mode === 'movement') {
      values['amount'] = r ? Number(r['amount']) / 100 : '';
      values['date'] ??= this.tracker.today();
      const destinations = this.catalog().map((item) => ({ value: item.id, label: item.name }));
      const prior = record as Transaction | undefined;
      const funding = prior?.funding?.[0];
      const receipt = this.life.data().transactions.find((item) => item.id === funding?.incomeId);
      values['funding'] = source
        ? 'source:' + source
        : receipt
          ? 'source:' + paymentSourceId(receipt, this.catalog())
          : '';
      fields = [
        field('amount', 'Amount (' + this.unit() + ')', 'number', true, {
          min: 0.01,
          step: '0.01',
        }),
        field('funding', 'From income source', 'select', true, {
          options: fundingOptions(
            this.life.data(),
            this.tracker.today(),
            this.tracker.data().preferences.currency,
            String(r?.['id'] ?? ''),
          ).filter((item) => !item.value || item.value.startsWith('source:')),
        }),
        field('sourceTransferToId', 'To income source', 'select', true, {
          options: [{ value: '', label: 'Choose source' }, ...destinations],
        }),
        field('date', 'Transaction date', 'date', true, { max: this.tracker.today() }),
        field('description', 'Description', 'textarea', false, { maxLength: 1000 }),
        field('betting', 'Transfer type', 'select', false, {
          options: [
            { value: '', label: 'Move existing funds' },
            { value: 'withdrawal', label: 'Withdraw funds to another source' },
          ],
        }),
      ];
    }
    if (mode === 'source') {
      values['color'] ??= '#16a77d';
      values['icon'] ??= 'wallet';
      fields = [
        field('name', 'Source name', 'text', true, { maxLength: 120 }),
        field('color', 'Source colour', 'color'),
        field('icon', 'Source icon', 'select', true, {
          options: this.sourceIcons.map((icon) => ({ value: icon, label: icon })),
        }),
      ];
    }
    if (mode === 'income') {
      values['sourceId'] =
        source ||
        String(
          values['sourceId'] ||
            this.catalog().find(
              (item) =>
                incomeSourceKey(item.name) === incomeSourceKey(String(values['source'] ?? '')),
            )?.id ||
            '__new',
        );
      fields = fields.filter((f) => f.key !== 'source');
      fields.unshift(
        field('sourceId', 'Choose income source', 'select', true, {
          options: [
            { value: '__new', label: 'Create a new source' },
            ...this.catalog().map((item) => ({ value: item.id, label: item.name })),
          ],
        }),
        field('source', 'Income source', 'text', true, {
          showWhen: { key: 'sourceId', value: '__new' },
          maxLength: 120,
          suggestions: this.catalog().map((item) => item.name),
        }),
      );
    }
    if (mode === 'expense' || mode === 'contribution') {
      const today = this.tracker.today();
      const life = this.life.data();
      const existing = (record as Transaction | SavingsContribution | undefined)?.funding;
      const options = [
        ...(existing?.length ? [{ value: 'keep', label: 'Keep existing funding' }] : []),
        ...fundingOptions(
          life,
          today,
          this.tracker.data().preferences.currency,
          String(r?.['id'] ?? ''),
        ),
      ];
      values['funding'] = source ? 'source:' + source : existing?.length ? 'keep' : '';
      fields.push(field('funding', 'Income funding', 'select', false, { options }));
      if (mode === 'expense') {
        fields.push(
          field('splitSource', 'Second funding source', 'select', false, {
            options: options.filter(
              (option) => !option.value || option.value.startsWith('source:'),
            ),
          }),
          field('splitAmount', 'Amount from second source', 'number', false, {
            min: 0.01,
            step: '0.01',
          }),
        );
      }
    }
    if (base)
      fields.push(
        field('betting', 'Betting activity', 'select', false, {
          options: [
            { value: '', label: 'None' },
            ...(mode === 'income'
              ? [
                  { value: 'win', label: 'Winnings' },
                  { value: 'refund', label: 'Stake refund' },
                ]
              : [
                  { value: 'stake', label: 'Stake placed' },
                  { value: 'lost', label: 'Stake settled as a loss' },
                ]),
          ],
        }),
      );
    if (['income', 'expense', 'account', 'savings', 'budget'].includes(mode)) {
      const basics: Record<string, string[]> = {
        income: ['accountId', 'amount', 'source', 'sourceId', 'date', 'description', 'estimated'],
        expense: ['accountId', 'amount', 'category', 'description', 'funding', 'date', 'estimated'],
        account: ['type', 'name', 'openingBalance'],
        savings: ['name', 'target'],
        budget: ['amount', 'category'],
      };
      fields = fields.map((f) => ({
        ...f,
        advanced: !basics[mode].includes(f.key),
        required: basics[mode].includes(f.key) ? f.required : false,
      }));
    }
    this.editor.set({
      mode,
      id: String(r?.['id'] ?? crypto.randomUUID()),
      title:
        (record ? 'Edit ' : 'Add ') +
        {
          source: 'income source',
          movement: 'income source transfer',
          income: 'income',
          expense: 'expense',
          transfer: 'account transfer',
          account: 'account',
          budget: 'budget',
          savings: 'savings goal',
          contribution: 'savings contribution',
          recurring: 'monthly schedule',
        }[mode],
      fields,
      values,
      revision: this.tracker.data().revision ?? 0,
    });
  }
  async save(v: FormValues) {
    const e = this.editor()!;
    if ((this.tracker.data().revision ?? 0) !== e.revision) {
      this.life.error.set('Data changed while this form was open. Close and reopen it.');
      return;
    }
    const str = (k: string) => String(v[k] ?? '').trim();
    try {
      let saved = false;
      const mode = e.mode;
      const life = this.life.data();
      if (mode === 'source') {
        const source: IncomeSource = {
          id: e.id,
          name: str('name'),
          color: str('color'),
          icon: str('icon'),
        };
        const ok = this.life.commit((draft) => {
          normalizeIncomeSources(draft);
          const oldName = (draft.incomeSources ?? []).find((item) => item.id === source.id)?.name;
          upsert((draft.incomeSources ??= []), source);
          if (oldName && oldName !== source.name) {
            for (const target of draft.targets ?? [])
              if (target.kind === 'income' && target.source === oldName)
                target.source = source.name;
            for (const rule of draft.recurring)
              if (rule.kind === 'income' && rule.source === oldName) rule.source = source.name;
          }
        });
        if (ok && (await this.tracker.settled())) this.editor.set(null);
        return;
      }
      if (mode === 'movement') {
        const destination = this.catalog().find((item) => item.id === str('sourceTransferToId'));
        if (!destination || str('funding') === 'source:' + destination.id)
          throw new Error('Choose two different income sources.');
        const amount = money(str('amount'));
        const date = str('date');
        const saved = this.life.saveTransaction({
          id: e.id,
          kind: 'transfer',
          amount,
          date,
          source: '',
          category: 'Source transfer',
          description: str('description'),
          accountId: '',
          toAccountId: '',
          sourceTransferToId: destination.id,
          betting: str('betting') === 'withdrawal' ? 'withdrawal' : undefined,
          funding: allocateIncome(life, str('funding'), amount, date, this.tracker.today(), e.id),
        });
        if (saved && (await this.tracker.settled())) this.editor.set(null);
        return;
      }
      const funding = (amount: number, previous: Transaction['funding']) => {
        const choice = str('funding');
        const second = str('splitSource');
        if (second) {
          if (!choice.startsWith('source:') || second === choice)
            throw new Error('Choose two different income sources for the split.');
          const portion = money(str('splitAmount'));
          if (portion >= amount)
            throw new Error('The second portion must be smaller than the expense.');
          const date = str('date'),
            today = this.tracker.today();
          return [
            ...allocateIncome(life, choice, amount - portion, date, today, e.id),
            ...allocateIncome(life, second, portion, date, today, e.id),
          ];
        }
        if (!choice) return undefined;
        if (choice === 'keep') {
          const original =
            e.mode === 'expense'
              ? life.transactions.find((r) => r.id === e.id)
              : life.contributions.find((r) => r.id === e.id);
          if (!original || !previous?.length || original.amount === amount) return previous;
          const allocated = previous.reduce((total, part) => total + Math.abs(part.amount), 0);
          if (Math.sign(amount) !== Math.sign(original.amount))
            throw new Error('Choose new funding when changing the allocation type.');
          if (e.mode === 'expense' && allocated === original.amount) {
            const keys = new Set(
              previous.map(({ incomeId }) =>
                paymentSourceId(
                  life.transactions.find((row) => row.id === incomeId)!,
                  this.catalog(),
                ),
              ),
            );
            if (keys.size === 1)
              return allocateIncome(
                life,
                'source:' + [...keys][0],
                amount,
                str('date'),
                this.tracker.today(),
                e.id,
              );
          }
          if (allocated > Math.abs(amount))
            throw new Error(
              'Choose funding for the new amount, or adjust the existing splits first.',
            );
          return previous;
        }
        if (amount < 0)
          throw new Error(
            'To release linked funding, use the allocation editor to select the original payments.',
          );
        return allocateIncome(life, choice, amount, str('date'), this.tracker.today(), e.id);
      };
      if (mode === 'account')
        saved = this.life.saveAccount({
          id: e.id,
          name: str('name'),
          type: str('type') as Account['type'],
          openingBalance: signedMoney(str('openingBalance')),
          openingDate: str('openingDate'),
        });
      if (mode === 'budget')
        saved = this.life.saveBudget({
          id: e.id,
          month: str('month'),
          category: str('category'),
          amount: money(str('amount')),
        });
      if (mode === 'savings')
        saved = this.life.saveSavings({
          id: e.id,
          name: str('name'),
          target: money(str('target')),
          deadline: str('deadline'),
        });
      if (mode === 'contribution')
        saved = this.life.contribute({
          id: e.id,
          goalId: str('goalId'),
          accountId: str('accountId'),
          date: str('date'),
          amount: money(str('amount')) * (str('direction') === 'withdraw' ? -1 : 1),
          note: str('note'),
          funding: funding(
            money(str('amount')) * (str('direction') === 'withdraw' ? -1 : 1),
            life.contributions.find((c) => c.id === e.id)?.funding,
          ),
        });
      if (mode === 'recurring') {
        const old = this.life.data().recurring.find((r) => r.id === e.id);
        saved = this.life.saveRecurring({
          id: e.id,
          kind: str('kind') as 'income' | 'expense',
          amount: money(str('amount')),
          startDate: str('startDate'),
          source: str('source'),
          category: str('category'),
          description: str('description'),
          accountId: str('accountId'),
          active: !!v['active'],
          posted: old?.posted ?? [],
        });
      }
      if (mode === 'income' || mode === 'expense' || mode === 'transfer') {
        const old = this.life.data().transactions.find((t) => t.id === e.id);
        const selected =
          mode === 'income'
            ? this.catalog().find(
                (item) =>
                  item.id === str('sourceId') ||
                  (str('sourceId') === '__new' &&
                    incomeSourceKey(item.name) === incomeSourceKey(str('source'))),
              )
            : undefined;
        const t: Transaction = {
          id: e.id,
          kind: mode,
          ...(mode !== 'transfer' && v['estimated'] ? { estimated: true } : {}),
          amount: money(str('amount')),
          date: str('date'),
          source: selected?.name ?? str('source'),
          betting: (str('betting') || undefined) as Transaction['betting'],
          ...(selected ? { sourceId: selected.id } : {}),
          category: mode === 'transfer' ? 'Transfer' : str('category'),
          description: str('description'),
          accountId: str('accountId'),
          toAccountId: mode === 'transfer' ? str('toAccountId') : '',
          funding: mode === 'expense' ? funding(money(str('amount')), old?.funding) : undefined,
          ...(old?.recurringId ? { recurringId: old.recurringId, occurrence: old.occurrence } : {}),
        };
        if (mode !== 'transfer' && v['recurring']) {
          saved = this.life.commit((l) => {
            if (t.kind === 'expense' && t.category === 'Savings Transfers')
              throw new Error('Use transfers or savings allocations for savings.');
            const id = crypto.randomUUID();
            l.recurring.push({
              id,
              kind: mode,
              amount: t.amount,
              startDate: t.date,
              source: t.source,
              category: t.category,
              description: t.description,
              accountId: t.accountId,
              active: true,
              posted: [t.date],
            });
            t.recurringId = id;
            t.occurrence = t.date;
            upsert(l.transactions, t);
            const cats = mode === 'income' ? l.incomeCategories : l.expenseCategories;
            if (!cats.includes(t.category)) cats.push(t.category);
          });
        } else saved = this.life.saveTransaction(t);
      }
      if (saved && (await this.tracker.settled())) this.editor.set(null);
    } catch (error) {
      this.life.error.set(error instanceof Error ? error.message : 'Check the entered values.');
    }
  }
  async removeSource() {
    const source = this.deletingSource();
    if (!source) return;
    const ok = this.life.commit((life) => {
      if (
        life.transactions.some(
          (row) => row.sourceId === source.id || row.sourceTransferToId === source.id,
        ) ||
        life.recurring.some(
          (rule) =>
            rule.kind === 'income' && incomeSourceKey(rule.source) === incomeSourceKey(source.name),
        ) ||
        life.targets?.some(
          (target) =>
            target.kind === 'income' &&
            incomeSourceKey(target.source) === incomeSourceKey(source.name),
        )
      )
        throw new Error(
          'Move this source’s records, schedules and targets to another source before deleting it.',
        );
      life.incomeSources = (life.incomeSources ?? []).filter((item) => item.id !== source.id);
    }, 'Income source deleted.');
    if (ok && (await this.tracker.settled())) {
      if (this.selectedSource() === source.id) this.selectedSource.set('');
      this.deletingSource.set(null);
    }
  }
  editTransaction(row: Transaction) {
    this.open(row.sourceTransferToId ? 'movement' : row.kind, row);
  }
  unfunded(row: Transaction) {
    return row.kind === 'expense'
      ? row.amount - sum((row.funding ?? []).map((part) => part.amount))
      : 0;
  }
  ask(section: Parameters<LifeService['remove']>[0], id: string, title: string) {
    this.deleting.set({ section, id, title });
  }
  async remove() {
    const d = this.deleting()!;
    if (this.life.remove(d.section, d.id) && (await this.tracker.settled()))
      this.deleting.set(null);
  }
  async post() {
    if (this.life.postRecurring() && (await this.tracker.settled())) this.posting.set(false);
  }
  toggleSchedule(r: RecurringTransaction) {
    this.life.saveRecurring({ ...r, active: !r.active });
  }
}
