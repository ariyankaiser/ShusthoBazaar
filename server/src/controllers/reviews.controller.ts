import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '../common/validation.js';
import { AuthenticatedRequest, Public, Roles } from '../security/auth.guards.js';
import {
  createComplaint,
  createDoctorProfile,
  createReview,
  deleteReview,
  listAllReviews,
  listMyReviews,
  listComplaints,
  listDoctors,
  listReviews,
  moderateReview,
  updateComplaint,
  updateReview,
} from '../services/reviewsComplaints.js';

const targetQuerySchema = z.object({
  targetType: z.enum(['product', 'seller', 'doctor']),
  targetId: z.string().trim().min(2).max(32),
});
const reviewSchema = z.object({
  targetType: z.enum(['product', 'seller', 'doctor']),
  targetId: z.string().trim().min(2).max(32),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(2000),
});
const updateReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(2000),
});
const moderationSchema = z.object({ visible: z.boolean() });
const complaintSchema = z.object({
  subject: z.string().trim().min(5).max(160),
  description: z.string().trim().min(10).max(4000),
  category: z.enum(['order', 'product', 'seller', 'doctor', 'payment', 'delivery', 'general']).default('general'),
  relatedOrderId: z.string().trim().min(4).max(32).optional(),
  productId: z.string().trim().min(2).max(32).optional(),
  sellerId: z.string().trim().min(2).max(32).optional(),
  doctorId: z.string().trim().min(2).max(32).optional(),
});
const complaintStatusSchema = z.object({
  status: z.enum(['open', 'in_review', 'resolved', 'rejected']),
  adminResolution: z.string().trim().min(3).max(4000),
});
const doctorSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  specialty: z.string().trim().min(2).max(120),
  bmdcRegistrationNo: z.string().trim().max(80).optional(),
  experienceYears: z.coerce.number().int().min(0).max(70).default(0),
  consultationFee: z.coerce.number().min(0).max(100000).default(0),
});

@Controller('reviews')
export class ReviewsController {
  @Roles('customer')
  @Get('mine')
  mine(@Req() request: AuthenticatedRequest) {
    return { reviews: listMyReviews(request.auth!.id) };
  }

  @Public()
  @Get()
  list(@Query() query: unknown) {
    const input = parseInput(targetQuerySchema, query);
    return listReviews(input.targetType, input.targetId);
  }

  @Roles('customer')
  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return { review: createReview(request.auth!.id, parseInput(reviewSchema, body)) };
  }

  @Roles('customer')
  @Patch(':id')
  update(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    return { review: updateReview(id, request.auth!.id, parseInput(updateReviewSchema, body)) };
  }

  @Roles('customer', 'admin')
  @Delete(':id')
  @HttpCode(200)
  remove(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return deleteReview(id, request.auth!.id, request.auth!.role === 'admin');
  }

  @Roles('admin')
  @Get('admin/all')
  adminList() {
    return { reviews: listAllReviews() };
  }

  @Roles('admin')
  @Patch(':id/moderation')
  moderate(@Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(moderationSchema, body);
    return moderateReview(id, input.visible);
  }
}

@Controller('complaints')
export class ComplaintsController {
  @Roles('customer', 'admin')
  @Get()
  list(@Req() request: AuthenticatedRequest, @Query('status') status = '') {
    const allowed = status ? parseInput(z.enum(['open', 'in_review', 'resolved', 'rejected']), status) : '';
    return { complaints: listComplaints(request.auth!, allowed) };
  }

  @Roles('customer')
  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return { complaint: createComplaint(request.auth!.id, parseInput(complaintSchema, body)) };
  }

  @Roles('admin')
  @Patch(':id')
  update(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    return { complaint: updateComplaint(id, request.auth!.id, parseInput(complaintStatusSchema, body)) };
  }
}

@Controller('doctors')
export class DoctorsController {
  @Public()
  @Get()
  list() {
    return { doctors: listDoctors() };
  }

  @Roles('admin')
  @Post()
  create(@Body() body: unknown) {
    return { doctor: createDoctorProfile(parseInput(doctorSchema, body)) };
  }
}
