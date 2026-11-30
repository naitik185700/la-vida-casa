import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { fromPaise, toPaise } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';

class CreateCustomerDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() @MinLength(7) phone!: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() notes?: string;
}

class UpdateCustomerDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() @MinLength(7) phone?: string;
  @IsOptional() @IsString() email?: string | null;
  @IsOptional() @IsString() notes?: string | null;
}

@Controller('customers')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('customers.manage')
export class CustomersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query('search') search?: string) {
    const customers = await this.prisma.customer.findMany({
      where: search?.trim()
        ? {
            OR: [
              { name: { contains: search.trim(), mode: 'insensitive' } },
              { phone: { contains: search.trim(), mode: 'insensitive' } },
              { email: { contains: search.trim(), mode: 'insensitive' } },
            ],
          }
        : {},
      include: {
        orders: {
          where: { status: OrderStatus.COMPLETED },
          select: { id: true, totalAmount: true, refundedAmount: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return customers.map((c) => {
      const totalSpentPaise = c.orders.reduce(
        (sum, o) => sum + Math.max(0, toPaise(o.totalAmount) - toPaise(o.refundedAmount)),
        0,
      );
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        notes: c.notes,
        visitsCount: c.orders.length,
        totalSpending: fromPaise(totalSpentPaise),
        lastOrderDate: c.orders[0]?.createdAt ?? null,
        createdAt: c.createdAt,
      };
    });
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        orders: {
          include: {
            items: true,
            invoice: { select: { invoiceNumber: true } },
            payments: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    const completed = customer.orders.filter((o) => o.status === OrderStatus.COMPLETED);
    const totalSpentPaise = completed.reduce(
      (sum, o) => sum + Math.max(0, toPaise(o.totalAmount) - toPaise(o.refundedAmount)),
      0,
    );

    return {
      ...customer,
      visitsCount: completed.length,
      totalSpending: fromPaise(totalSpentPaise),
      lastOrderDate: completed[0]?.createdAt ?? null,
      orders: customer.orders.map((o) => ({
        ...o,
        totalAmount: Number(o.totalAmount),
        paidAmount: Number(o.paidAmount),
      })),
    };
  }

  @Post()
  async create(@Body() dto: CreateCustomerDto) {
    const phone = dto.phone.trim();
    const existing = await this.prisma.customer.findUnique({ where: { phone } });
    if (existing) throw new BadRequestException('Customer with this phone already exists');
    return this.prisma.customer.create({
      data: {
        name: dto.name.trim(),
        phone,
        email: dto.email?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
    });
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateCustomerDto) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Customer not found');
    return this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim() || null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
    });
  }
}
