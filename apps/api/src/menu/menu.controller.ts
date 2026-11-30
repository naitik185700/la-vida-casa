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
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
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
import { MenuService } from './menu.service';

class CreateCategoryDto {
  @IsString() @MinLength(2) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

class UpdateCategoryDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() description?: string | null;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class VariantInputDto {
  @IsString() @MinLength(1) name!: string;
  @IsNumber() @Min(0) price!: number;
  @IsOptional() @IsNumber() @Min(0) costPrice?: number | null;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

class CreateProductDto {
  @IsString() categoryId!: string;
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsNumber() @Min(0) basePrice!: number;
  @IsOptional() @IsNumber() @Min(0) costPrice?: number | null;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants?: VariantInputDto[];
}

class UpdateProductDto {
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsString() description?: string | null;
  @IsOptional() @IsString() imageUrl?: string | null;
  @IsOptional() @IsNumber() @Min(0) basePrice?: number;
  @IsOptional() @IsNumber() @Min(0) costPrice?: number | null;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional() @IsBoolean() isArchived?: boolean;
}

class UpdateVariantDto {
  @IsOptional() @IsString() @MinLength(1) name?: string;
  @IsOptional() @IsNumber() @Min(0) price?: number;
  @IsOptional() @IsNumber() @Min(0) costPrice?: number | null;
  @IsOptional() @IsBoolean() isDefault?: boolean;
  @IsOptional() @IsBoolean() isAvailable?: boolean;
  @IsOptional() @IsBoolean() isArchived?: boolean;
}

@Controller('menu')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get()
  @RequirePermissions('menu.view')
  async getMenu(
    @Query('includeUnavailable') includeUnavailable?: string,
    @Query('includeArchived') includeArchived?: string,
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.menuService.getFullMenu({
      includeUnavailable: includeUnavailable === 'true',
      includeArchived: includeArchived === 'true',
      search,
      categoryId,
    });
  }

  @Get('categories')
  @RequirePermissions('menu.view')
  async listCategories() {
    return this.menuService.listCategories();
  }

  @Post('categories')
  @RequirePermissions('menu.manage')
  async createCategory(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.menuService.createCategory(dto, user.id);
  }

  @Patch('categories/:id')
  @RequirePermissions('menu.manage')
  async updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menuService.updateCategory(id, dto, user.id);
  }

  @Post('products')
  @RequirePermissions('menu.manage')
  async createProduct(@Body() dto: CreateProductDto, @CurrentUser() user: AuthenticatedUser) {
    return this.menuService.createProduct(dto, user.id);
  }

  @Patch('products/:id')
  @RequirePermissions('menu.manage')
  async updateProduct(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menuService.updateProduct(id, dto, user.id);
  }

  @Delete('products/:id')
  @RequirePermissions('menu.manage')
  async deleteOrArchiveProduct(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.menuService.deleteOrArchiveProduct(id, user.id);
  }

  @Post('products/:id/variants')
  @RequirePermissions('menu.manage')
  async addVariant(
    @Param('id') productId: string,
    @Body() dto: VariantInputDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menuService.addVariant(productId, dto, user.id);
  }

  @Patch('variants/:variantId')
  @RequirePermissions('menu.manage')
  async updateVariant(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateVariantDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menuService.updateVariant(variantId, dto, user.id);
  }

  @Delete('variants/:variantId')
  @RequirePermissions('menu.manage')
  async deleteOrArchiveVariant(
    @Param('variantId') variantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.menuService.deleteOrArchiveVariant(variantId, user.id);
  }
}
