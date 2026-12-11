import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  DiscountType,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { istDayEnd, istDayStart, parseIstDateString } from '../common/date-range.util';
import { OrdersService } from './orders.service';

class OrderItemDto {
  @IsString() productId!: string;
  @IsOptional() @IsString() variantId?: string | null;
  @IsInt() @Min(1) quantity!: number;
  @IsOptional() @IsString() instructions?: string | null;
}

class PaymentEntryDto {
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @IsNumber() @Min(0.01) amount!: number;
  @IsOptional() @IsString() reference?: string | null;
  @IsOptional() @IsString() idempotencyKey?: string | null;
}

class CreateOrderDto {
  @IsOptional() @IsEnum(OrderType) orderType?: OrderType;
  @IsOptional() @IsString() tableNumber?: string | null;
  @IsOptional() @IsString() customerId?: string | null;
  @IsOptional() @IsString() customerName?: string | null;
  @IsOptional() @IsString() customerPhone?: string | null;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsEnum(DiscountType) discountType?: DiscountType | null;
  @IsOptional() @IsNumber() @Min(0) discountValue?: number | null;
  @IsOptional() @IsString() discountReason?: string | null;
  @IsOptional() @IsString() discountCode?: string | null;
  @IsOptional() @IsString() idempotencyKey?: string | null;
  @IsOptional() @IsBoolean() isDraft?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentEntryDto)
  payments?: PaymentEntryDto[];

  @IsOptional() @IsBoolean() completeImmediately?: boolean;
}

class UpdateDraftDto {
  @IsOptional() @IsEnum(OrderType) orderType?: OrderType;
  @IsOptional() @IsString() tableNumber?: string | null;
  @IsOptional() @IsString() customerId?: string | null;
  @IsOptional() @IsString() customerName?: string | null;
  @IsOptional() @IsString() customerPhone?: string | null;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsEnum(DiscountType) discountType?: DiscountType | null;
  @IsOptional() @IsNumber() @Min(0) discountValue?: number | null;
  @IsOptional() @IsString() discountReason?: string | null;
  @IsOptional() @IsString() discountCode?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items?: OrderItemDto[];
}

class FinalizeDraftDto extends UpdateDraftDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentEntryDto)
  payments?: PaymentEntryDto[];

  @IsOptional() @IsBoolean() completeImmediately?: boolean;
}

class RecordPaymentsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentEntryDto)
  payments!: PaymentEntryDto[];

  @IsOptional() @IsBoolean() completeImmediately?: boolean;
  @IsOptional() @IsString() customerName?: string | null;
  @IsOptional() @IsString() customerPhone?: string | null;
}

class UpdateStatusDto {
  @IsEnum(OrderStatus) status!: OrderStatus;
}

class CancelOrderDto {
  @IsString() @MinLength(3) reason!: string;
}

class RefundItemDto {
  @IsString() orderItemId!: string;
  @IsInt() @Min(1) quantity!: number;
}

class RefundOrderDto {
  @IsOptional() @IsNumber() @Min(0.01) amount?: number;
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @IsString() @MinLength(3) reason!: string;
  @IsOptional() @IsBoolean() isFullRefund?: boolean;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RefundItemDto)
  items?: RefundItemDto[];
}

@Controller('orders')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @RequirePermissions('pos.use')
  async createOrder(@Body() dto: CreateOrderDto, @CurrentUser() user: AuthenticatedUser) {
    return this.ordersService.createOrder(dto, user.id);
  }

  @Get()
  @RequirePermissions('orders.view')
  async listOrders(
    @Query('search') search?: string,
    @Query('status') status?: OrderStatus,
    @Query('excludeDrafts') excludeDrafts?: string,
    @Query('paymentStatus') paymentStatus?: PaymentStatus,
    @Query('paymentMethod') paymentMethod?: PaymentMethod,
    @Query('orderType') orderType?: OrderType,
    @Query('cashierId') cashierId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    let parsedStart: Date | undefined;
    let parsedEnd: Date | undefined;
    if (startDate) {
      const s = parseIstDateString(startDate);
      parsedStart = istDayStart(s.year, s.month, s.day);
    }
    if (endDate) {
      const e = parseIstDateString(endDate);
      parsedEnd = istDayEnd(e.year, e.month, e.day);
    }

    return this.ordersService.listOrders({
      search,
      status,
      excludeDrafts: excludeDrafts === 'true',
      paymentStatus,
      paymentMethod,
      orderType,
      cashierId,
      startDate: parsedStart,
      endDate: parsedEnd,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
  }

  @Get(':id')
  @RequirePermissions('orders.view')
  async getOrder(@Param('id') id: string) {
    return this.ordersService.getOrderById(id);
  }

  @Patch(':id/draft')
  @RequirePermissions('pos.use')
  async updateDraft(
    @Param('id') id: string,
    @Body() dto: UpdateDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.updateDraft(id, dto, user.id);
  }

  @Post(':id/finalize')
  @RequirePermissions('pos.use')
  async finalizeDraft(
    @Param('id') id: string,
    @Body() dto: FinalizeDraftDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.finalizeDraft(id, dto, user.id);
  }

  @Delete(':id/draft')
  @RequirePermissions('pos.use')
  async deleteDraft(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.ordersService.deleteDraft(id, user.id);
  }

  @Post(':id/payments')
  @RequirePermissions('payments.record')
  async recordPayments(
    @Param('id') id: string,
    @Body() dto: RecordPaymentsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.recordPayments(
      id,
      dto.payments,
      user.id,
      Boolean(dto.completeImmediately),
      {
        customerName: dto.customerName,
        customerPhone: dto.customerPhone,
      },
    );
  }

  @Patch(':id/status')
  @RequirePermissions('orders.manage_active')
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.updateStatus(id, dto.status, user.id);
  }

  @Post(':id/cancel')
  @RequirePermissions('orders.cancel')
  async cancelOrder(
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.cancelOrder(id, dto.reason, user.id);
  }

  @Post(':id/refund')
  @RequirePermissions('orders.refund')
  async refundOrder(
    @Param('id') id: string,
    @Body() dto: RefundOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.refundOrder(id, dto, user.id);
  }
}
