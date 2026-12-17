import { describe, expect, it } from 'vitest';
import { emptyData } from '../models/tracker';
import { validateData } from './data-validation';
import { blankReview, reviewSummary } from './weekly-review';

describe('Sunday review', () => {
  it('summarises Monday through today without counting transfers, wishlisted jobs or future records', () => {
    const data = emptyData();
    const life = data.life!;
    const base = { source: '', category: 'Food', description: '', accountId: '', toAccountId: '' };
    life.transactions = [
      { ...base, id: '1', kind: 'income', date: '2026-12-14', amount: 150 },
      { ...base, id: '2', kind: 'expense', date: '2026-12-17', amount: 40 },
      { ...base, id: '3', kind: 'transfer', date: '2026-12-17', amount: 50 },
      { ...base, id: '4', kind: 'expense', date: '2026-12-18', amount: 70 },
      { ...base, id: '5', kind: 'expense', date: '2026-12-13', amount: 90 },
    ];
    life.contributions = [
      { id: 's', goalId: 'g', accountId: 'a', date: '2026-12-16', amount: 10, note: '' },
    ];
    const job = {
      company: 'Example',
      position: 'Engineer',
      date: '2026-12-17',
      link: '',
      notes: '',
    };
    life.jobs = [
      { ...job, id: 'a', status: 'Applied' },
      { ...job, id: 'b', status: 'Wishlist' },
    ];
    expect(reviewSummary(data, '2026-12-17', '2026-12-17')).toMatchObject({
      start: '2026-12-14',
      end: '2026-12-20',
      through: '2026-12-17',
      earned: 150,
      spent: 40,
      saved: 10,
      applications: 1,
      topSpending: [['Food', 40]],
    });
  });

  it('preserves reviews through validation and rejects non-Monday keys', () => {
    const data = emptyData();
    const review = { ...blankReview(), improve: 'Finish the demo.', outsideApplications: 2 };
    data.weeklyReviews = { '2026-12-14': review };
    expect(validateData(JSON.parse(JSON.stringify(data))).weeklyReviews).toEqual(
      data.weeklyReviews,
    );
    data.weeklyReviews = { '2026-12-15': review };
    expect(() => validateData(data)).toThrow('Invalid weekly review');
  });
});
