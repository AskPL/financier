import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialState, validateState, validateTransaction, calculate, cents, today, addDays,
  balance, personSignedBalance, buildSchedule, installmentStatus, debtRemaining,
  shiftFuelStats, shiftTotals, syncRepairWalletAccounting
} from './core.js';

test('safe math parser evaluates expressions without eval', () => {
  assert.equal(calculate('250+180'), 430);
  assert.equal(calculate('(100+50)*2'), 300);
  assert.equal(cents('125.50+24.50'), 15000);
});

test('account balance and signed person debt balance', () => {
  const s = initialState();
  s.accounts.push({ id: 'a1', name: 'Карта', kind: 'card', opening: 100000 });
  s.debts.push({ id: 'd1', name: 'Алексей', direction: 'owed', opening: 0, schedule: [] });
  s.transactions.push(
    { id: 't1', type: 'lend', amount: 30000, date: today(), accountId: 'a1', debtId: 'd1', createdAt: 1 },
    { id: 't2', type: 'repay_in', amount: 10000, date: today(), accountId: 'a1', debtId: 'd1', createdAt: 2 }
  );
  assert.equal(balance(s, 'a1'), 80000);
  assert.equal(personSignedBalance(s, 'd1'), 20000);
});

test('validateState soft-recovers future dates and deleted categories without locking DB', () => {
  const s = initialState();
  s.accounts.push({ id: 'a1', name: 'Карта', kind: 'card', opening: 50000 });
  s.transactions.push({
    id: 't-future',
    type: 'expense',
    amount: 5000,
    date: addDays(today(), 2),
    accountId: 'a1',
    categoryId: 'deleted-cat',
    importance: 'needed',
    createdAt: 1
  });
  const validated = validateState(s);
  assert.equal(validated.transactions.length, 1);
  assert.equal(validated.transactions[0].categoryId, 'other');
  // Strict validation on new input still rejects future date
  assert.throws(() => validateTransaction(validated, validated.transactions[0], null));
});

test('installment schedule splits total accurately', () => {
  const sch = buildSchedule(10000, 3, today(), 'month');
  assert.equal(sch.length, 3);
  assert.equal(sch.reduce((n, p) => n + p.amount, 0), 10000);
});

test('courier fuel stats calculate liters and cost from odometer', () => {
  const s = initialState();
  s.courier.fuelPer100 = 10;
  s.courier.fuelPrice = 6000; // 60 RUB/L
  const f = shiftFuelStats(s, { odoStart: 10000, odoEnd: 10100 });
  assert.equal(f.km, 100);
  assert.equal(f.liters, 10);
  assert.equal(f.cost, 60000);
});

test('repair wallet accounting handles prepayment, remaining handover, and downward refund', () => {
  const s = initialState();
  s.accounts.push({ id: 'a1', name: 'Карта', kind: 'card', opening: 0 });
  const dev = {
    id: 'dev1',
    orderNum: 101,
    title: 'iPhone 13',
    status: 'call',
    totalPrice: 300000,
    prepayment: 100000,
    partsCost: 50000,
    services: []
  };
  // Stage 4: Prepayment 1000 RUB
  const r1 = syncRepairWalletAccounting(s, dev, 'a1');
  assert.equal(r1.creditedIncome, 100000);
  assert.equal(balance(s, 'a1'), 100000);

  // Stage 7: Handover -> +2000 RUB income, -500 RUB parts
  dev.status = 'archived';
  const r2 = syncRepairWalletAccounting(s, dev, 'a1');
  assert.equal(r2.creditedIncome, 200000);
  assert.equal(r2.debitedParts, 50000);
  assert.equal(balance(s, 'a1'), 250000);

  // Downward adjustment: client got 500 RUB discount after handover -> -500 RUB refund tx
  dev.totalPrice = 250000;
  const r3 = syncRepairWalletAccounting(s, dev, 'a1');
  assert.equal(r3.creditedIncome, -50000);
  assert.equal(balance(s, 'a1'), 200000);
});
