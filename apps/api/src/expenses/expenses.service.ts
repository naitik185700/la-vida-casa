import { Injectable, NotFoundException } from '@nestjs/common';
import { ExpenseCategory, PaymentMethod, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { DatePreset, resolveDateRange } from '../common/date-range.util';
import { fromPaise, toPaise } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listExpenses(params: {
    preset?: DatePreset;
    startDate?: string;
    endDate?: string;
    category?: ExpenseCategory;
  }) {
    const range = resolveDateRange(params.preset ?? 'thisMonth', params.startDate, params.endDate);
    const where: Prisma.ExpenseWhereInput = {
      expenseDate: { gte: range.start, lte: range.end },
      ...(params.category ? { category: params.category } : {}),
    };

    const rows = await this.prisma.expense.findMany({
      where,
      include: { recordedBy: { select: { id: true, name: true } } },
      orderBy: { expenseDate: 'desc' },
    });

    const totalPaise = rows.reduce((sum, e) => sum + toPaise(e.amount), 0);
    const byCategory = new Map<string, number>();
    for (const e of rows) {
      byCategory.set(e.category, (byCategory.get(e.category) || 0) + toPaise(e.amount));
    }

    return {
      range: { start: range.start.toISOString(), end: range.end.toISOString(), label: range.label },
      totalExpenses: fromPaise(totalPaise),
      categoryBreakdown: Array.from(byCategory.entries()).map(([category, paise]) => ({
        category,
        amount: fromPaise(paise),
      })),
      items: rows.map((e) => ({
        ...e,
        amount: Number(e.amount),
      })),
    };
  }

  async createExpense(
    data: {
      category: ExpenseCategory;
      title: string;
      description?: string;
      amount: number;
      expenseDate?: string;
      paymentMethod?: PaymentMethod;
      receiptUrl?: string;
    },
    actorId: string,
  ) {
    const created = await this.prisma.expense.create({
      data: {
        category: data.category,
        title: data.title.trim(),
        description: data.description?.trim() || null,
        amount: data.amount.toFixed(2),
        expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
        paymentMethod: data.paymentMethod ?? PaymentMethod.CASH,
        receiptUrl: data.receiptUrl?.trim() || null,
        recordedById: actorId,
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'EXPENSE_CREATED',
      entityType: 'Expense',
      entityId: created.id,
      details: { title: created.title, category: created.category, amount: data.amount },
    });

    return { ...created, amount: Number(created.amount) };
  }

  async updateExpense(
    id: string,
    data: {
      category?: ExpenseCategory;
      title?: string;
      description?: string | null;
      amount?: number;
      expenseDate?: string;
      paymentMethod?: PaymentMethod;
      receiptUrl?: string | null;
    },
    actorId: string,
  ) {
    const existing = await this.prisma.expense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Expense not found');

    const updated = await this.prisma.expense.update({
      where: { id },
      data: {
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description?.trim() || null } : {}),
        ...(data.amount !== undefined ? { amount: data.amount.toFixed(2) } : {}),
        ...(data.expenseDate !== undefined ? { expenseDate: new Date(data.expenseDate) } : {}),
        ...(data.paymentMethod !== undefined ? { paymentMethod: data.paymentMethod } : {}),
        ...(data.receiptUrl !== undefined ? { receiptUrl: data.receiptUrl?.trim() || null } : {}),
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'EXPENSE_UPDATED',
      entityType: 'Expense',
      entityId: id,
      details: data as Record<string, unknown>,
    });

    return { ...updated, amount: Number(updated.amount) };
  }

  async deleteExpense(id: string, actorId: string) {
    const existing = await this.prisma.expense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Expense not found');
    await this.prisma.expense.delete({ where: { id } });
    await this.audit.log({
      userId: actorId,
      action: 'EXPENSE_DELETED',
      entityType: 'Expense',
      entityId: id,
      details: { title: existing.title, amount: Number(existing.amount) },
    });
    return { deleted: true };
  }
}
