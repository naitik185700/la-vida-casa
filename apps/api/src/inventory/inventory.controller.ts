import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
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
import { InventoryService } from './inventory.service';

class CreateIngredientDto {
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsString() sku?: string;
  @IsString() @MinLength(1) unit!: string;
  @IsOptional() @IsNumber() @Min(0) costPerUnit?: number;
  @IsOptional() @IsNumber() @Min(0) minStockLevel?: number;
  @IsOptional() @IsNumber() @Min(0) initialStock?: number;
}

class AdjustStockDto {
  @IsEnum(['ADJUSTMENT', 'WASTAGE']) type!: 'ADJUSTMENT' | 'WASTAGE';
  @IsNumber() quantity!: number;
  @IsOptional() @IsNumber() @Min(0) minStockLevel?: number;
  @IsOptional() @IsNumber() @Min(0) costPerUnit?: number;
  @IsOptional() @IsString() notes?: string;
}

class CreateSupplierDto {
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsString() contactPerson?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() gstin?: string;
}

class PurchaseItemDto {
  @IsString() ingredientId!: string;
  @IsNumber() @Min(0.001) quantity!: number;
  @IsNumber() @Min(0) unitCost!: number;
}

class RecordPurchaseDto {
  @IsOptional() @IsString() supplierId?: string | null;
  @IsOptional() @IsString() invoiceRef?: string;
  @IsOptional() @IsString() purchaseDate?: string;
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsString() notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemDto)
  items!: PurchaseItemDto[];
}

class RecipeItemDto {
  @IsString() ingredientId!: string;
  @IsNumber() @Min(0.001) quantity!: number;
}

class UpsertRecipeDto {
  @IsString() productId!: string;
  @IsOptional() @IsString() variantId?: string | null;
  @IsOptional() @IsString() notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemDto)
  items!: RecipeItemDto[];
}

@Controller('inventory')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('inventory.manage')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  list() {
    return this.inventoryService.listInventory();
  }

  @Post('ingredients')
  createIngredient(@Body() dto: CreateIngredientDto, @CurrentUser() user: AuthenticatedUser) {
    return this.inventoryService.createIngredient(dto, user.id);
  }

  @Post('ingredients/:id/adjust')
  adjustStock(
    @Param('id') id: string,
    @Body() dto: AdjustStockDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inventoryService.adjustStock(id, dto, user.id);
  }

  @Get('movements')
  listMovements(@Query('ingredientId') ingredientId?: string) {
    return this.inventoryService.listMovements(ingredientId);
  }

  @Get('suppliers')
  listSuppliers() {
    return this.inventoryService.listSuppliers();
  }

  @Post('suppliers')
  createSupplier(@Body() dto: CreateSupplierDto) {
    return this.inventoryService.createSupplier(dto);
  }

  @Get('purchases')
  listPurchases() {
    return this.inventoryService.listPurchases();
  }

  @Post('purchases')
  recordPurchase(@Body() dto: RecordPurchaseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.inventoryService.recordPurchase(dto, user.id);
  }

  @Get('recipes')
  listRecipes() {
    return this.inventoryService.listRecipes();
  }

  @Post('recipes')
  upsertRecipe(@Body() dto: UpsertRecipeDto, @CurrentUser() user: AuthenticatedUser) {
    return this.inventoryService.upsertRecipe(dto, user.id);
  }

  @Delete('recipes/:id')
  deleteRecipe(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.inventoryService.deleteRecipe(id, user.id);
  }
}
