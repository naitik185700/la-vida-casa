import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { OrderStatus, RoleName } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { IsBoolean, IsEmail, IsEnum, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { fromPaise, toPaise } from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';

class CreateStaffDto {
  @IsString() @MinLength(2) name!: string;
  @IsEmail() email!: string;
  @IsOptional() @IsString() phone?: string;
  @IsString() @MinLength(6) password!: string;
  @IsEnum(RoleName) role!: RoleName;
}

class ResetPasswordDto {
  @IsString() @MinLength(6) newPassword!: string;
}

class ToggleStatusDto {
  @IsBoolean() isActive!: boolean;
}

class OpenShiftDto {
  @IsNumber() @Min(0) openingCash!: number;
  @IsOptional() @IsString() notes?: string;
}

class CloseShiftDto {
  @IsNumber() @Min(0) closingCash!: number;
  @IsOptional() @IsString() notes?: string;
}

@Controller('staff')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StaffController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('staff.manage')
  async listStaff() {
    const users = await this.prisma.user.findMany({
      include: {
        role: true,
        ordersCashier: {
          where: { status: OrderStatus.COMPLETED },
          select: { id: true, totalAmount: true, refundedAmount: true, createdAt: true },
        },
        shifts: {
          orderBy: { openedAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return users.map((u) => {
      const salesPaise = u.ordersCashier.reduce(
        (sum, o) => sum + Math.max(0, toPaise(o.totalAmount) - toPaise(o.refundedAmount)),
        0,
      );
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: u.role.name,
        roleDisplayName: u.role.displayName,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt,
        completedOrderCount: u.ordersCashier.length,
        totalSalesAmount: fromPaise(salesPaise),
        recentShifts: u.shifts.map((s) => ({
          ...s,
          openingCash: Number(s.openingCash),
          closingCash: s.closingCash !== null ? Number(s.closingCash) : null,
          expectedCash: s.expectedCash !== null ? Number(s.expectedCash) : null,
        })),
        createdAt: u.createdAt,
      };
    });
  }

  @Post()
  @RequirePermissions('staff.manage')
  async createStaff(@Body() dto: CreateStaffDto, @CurrentUser() actor: AuthenticatedUser) {
    const email = dto.email.trim().toLowerCase();
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new BadRequestException('A staff account with this email already exists');

    const role = await this.prisma.role.findUniqueOrThrow({ where: { name: dto.role } });
    const created = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        phone: dto.phone?.trim() || null,
        passwordHash: await bcrypt.hash(dto.password, 12),
        roleId: role.id,
        isActive: true,
      },
      include: { role: true },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'STAFF_CREATED',
      entityType: 'User',
      entityId: created.id,
      details: { email: created.email, role: created.role.name },
    });

    return {
      id: created.id,
      name: created.name,
      email: created.email,
      phone: created.phone,
      role: created.role.name,
      roleDisplayName: created.role.displayName,
      isActive: created.isActive,
    };
  }

  @Patch(':id/status')
  @RequirePermissions('staff.manage')
  async toggleStatus(
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (id === actor.id && !dto.isActive) {
      throw new BadRequestException('You cannot disable your own active owner account');
    }
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Staff member not found');

    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: dto.isActive },
    });

    await this.audit.log({
      userId: actor.id,
      action: dto.isActive ? 'STAFF_ENABLED' : 'STAFF_DISABLED',
      entityType: 'User',
      entityId: id,
      details: { email: target.email },
    });

    return { id: updated.id, isActive: updated.isActive };
  }

  @Post(':id/reset-password')
  @RequirePermissions('staff.manage')
  async resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Staff member not found');

    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(dto.newPassword, 12) },
    });

    await this.audit.log({
      userId: actor.id,
      action: 'STAFF_PASSWORD_RESET',
      entityType: 'User',
      entityId: id,
      details: { email: target.email },
    });

    return { updated: true };
  }

  @Get('shifts/current')
  async getCurrentShift(@CurrentUser() user: AuthenticatedUser) {
    const shift = await this.prisma.shift.findFirst({
      where: { userId: user.id, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });
    if (!shift) return null;
    return {
      ...shift,
      openingCash: Number(shift.openingCash),
    };
  }

  @Post('shifts/open')
  async openShift(@Body() dto: OpenShiftDto, @CurrentUser() user: AuthenticatedUser) {
    const open = await this.prisma.shift.findFirst({
      where: { userId: user.id, status: 'OPEN' },
    });
    if (open) throw new BadRequestException('You already have an open shift');

    const shift = await this.prisma.shift.create({
      data: {
        userId: user.id,
        openingCash: dto.openingCash.toFixed(2),
        notes: dto.notes?.trim() || null,
        status: 'OPEN',
      },
    });
    return { ...shift, openingCash: Number(shift.openingCash) };
  }

  @Post('shifts/:id/close')
  async closeShift(
    @Param('id') id: string,
    @Body() dto: CloseShiftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const shift = await this.prisma.shift.findUnique({
      where: { id },
      include: { payments: { where: { method: 'CASH', status: 'CAPTURED' } } },
    });
    if (!shift || shift.status === 'CLOSED') {
      throw new NotFoundException('Open shift not found');
    }
    if (shift.userId !== user.id && user.role !== 'OWNER') {
      throw new BadRequestException('Cannot close another staff member shift');
    }

    const cashInPaise = shift.payments.reduce((s, p) => s + toPaise(p.amount), 0);
    const expectedPaise = toPaise(shift.openingCash) + cashInPaise;

    const closed = await this.prisma.shift.update({
      where: { id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closingCash: dto.closingCash.toFixed(2),
        expectedCash: fromPaise(expectedPaise).toFixed(2),
        notes: dto.notes?.trim() || shift.notes,
      },
    });

    return {
      ...closed,
      openingCash: Number(closed.openingCash),
      closingCash: Number(closed.closingCash),
      expectedCash: Number(closed.expectedCash),
    };
  }
}
