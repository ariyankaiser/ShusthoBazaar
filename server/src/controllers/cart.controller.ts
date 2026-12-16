import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import {
  addCartBundle,
  addCartItem,
  applyCartCoupon,
  clearCartItems,
  getCart,
  removeCartBundle,
  removeCartCoupon,
  removeCartItem,
  updateCartBundle,
  updateCartItem,
} from '../services/cart.js';
import { parseProductId } from '../utils/ids.js';
import { AuthenticatedRequest, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';

const addItemSchema = z.object({
  productId: z.string().regex(/^p\d{3,}$/i),
  quantity: z.coerce.number().int().min(1).max(1000).default(1),
});
const addBundleSchema = z.object({
  bundleId: z.coerce.number().int().min(1),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
});
const quantitySchema = z.object({ quantity: z.coerce.number().int().min(1).max(1000) });
const couponSchema = z.object({ code: z.string().trim().min(1).max(30) });

@Roles('customer')
@Controller('cart')
export class CartController {
  @Get()
  get(@Req() request: AuthenticatedRequest, @Query('addressId') addressId?: string) {
    return getCart(request.auth!.id, addressId);
  }

  @Delete()
  clear(@Req() request: AuthenticatedRequest) {
    clearCartItems(request.auth!.id);
    return getCart(request.auth!.id);
  }

  @Post('items')
  add(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(addItemSchema, body);
    addCartItem(request.auth!.id, parseProductId(input.productId), input.quantity);
    return getCart(request.auth!.id);
  }

  @Patch('items/:productId')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('productId') productId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(quantitySchema, body);
    updateCartItem(request.auth!.id, parseProductId(productId), input.quantity);
    return getCart(request.auth!.id);
  }

  @Delete('items/:productId')
  remove(@Req() request: AuthenticatedRequest, @Param('productId') productId: string) {
    removeCartItem(request.auth!.id, parseProductId(productId));
    return getCart(request.auth!.id);
  }

  @Post('bundles')
  addBundle(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(addBundleSchema, body);
    addCartBundle(request.auth!.id, input.bundleId, input.quantity);
    return getCart(request.auth!.id);
  }

  @Patch('bundles/:bundleId')
  updateBundle(
    @Req() request: AuthenticatedRequest,
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Body() body: unknown,
  ) {
    const input = parseInput(quantitySchema, body);
    updateCartBundle(request.auth!.id, bundleId, input.quantity);
    return getCart(request.auth!.id);
  }

  @Delete('bundles/:bundleId')
  removeBundle(
    @Req() request: AuthenticatedRequest,
    @Param('bundleId', ParseIntPipe) bundleId: number,
  ) {
    removeCartBundle(request.auth!.id, bundleId);
    return getCart(request.auth!.id);
  }

  @Post('coupon')
  @HttpCode(200)
  applyCoupon(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(couponSchema, body);
    applyCartCoupon(request.auth!.id, input.code);
    return getCart(request.auth!.id);
  }

  @Delete('coupon')
  removeCoupon(@Req() request: AuthenticatedRequest) {
    removeCartCoupon(request.auth!.id);
    return getCart(request.auth!.id);
  }
}