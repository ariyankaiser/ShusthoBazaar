import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthenticatedRequest, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { AppError } from '../middleware/errors.js';
import {
  createReminder,
  deleteReminder,
  listReminders,
  logReminderDose,
  toggleReminder,
} from '../services/reminders.js';

const createSchema = z.object({
  medicineName: z.string().trim().min(2).max(200),
  dosage: z.string().trim().min(1).max(100),
  scheduleTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1).max(6),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const toggleSchema = z.object({
  isActive: z.boolean(),
});

const logSchema = z.object({
  scheduleTime: z.string().regex(/^\d{2}:\d{2}$/),
  status: z.enum(['taken', 'skipped']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

function parseReminderId(raw: string) {
  const match = /^rem-(\d+)$/i.exec(raw) || /^(\d+)$/.exec(raw);
  if (!match) throw new AppError(400, 'Invalid reminder ID.');
  return Number(match[1]);
}

@Roles('customer')
@Controller('reminders')
export class RemindersController {
  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return { reminders: listReminders(req.auth!.id) };
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(createSchema, body);
    return { reminders: createReminder(req.auth!.id, input) };
  }

  @Patch(':id')
  toggle(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(toggleSchema, body);
    return { reminders: toggleReminder(req.auth!.id, parseReminderId(id), input.isActive) };
  }

  @Post(':id/log')
  @HttpCode(200)
  log(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(logSchema, body);
    return { reminders: logReminderDose(req.auth!.id, parseReminderId(id), input) };
  }

  @Delete(':id')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return { reminders: deleteReminder(req.auth!.id, parseReminderId(id)) };
  }
}
