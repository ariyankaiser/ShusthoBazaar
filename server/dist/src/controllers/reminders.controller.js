var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { AppError } from '../middleware/errors.js';
import { createReminder, deleteReminder, listReminders, logReminderDose, toggleReminder, } from '../services/reminders.js';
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
function parseReminderId(raw) {
    const match = /^rem-(\d+)$/i.exec(raw) || /^(\d+)$/.exec(raw);
    if (!match)
        throw new AppError(400, 'Invalid reminder ID.');
    return Number(match[1]);
}
let RemindersController = class RemindersController {
    list(req) {
        return { reminders: listReminders(req.auth.id) };
    }
    create(req, body) {
        const input = parseInput(createSchema, body);
        return { reminders: createReminder(req.auth.id, input) };
    }
    toggle(req, id, body) {
        const input = parseInput(toggleSchema, body);
        return { reminders: toggleReminder(req.auth.id, parseReminderId(id), input.isActive) };
    }
    log(req, id, body) {
        const input = parseInput(logSchema, body);
        return { reminders: logReminderDose(req.auth.id, parseReminderId(id), input) };
    }
    remove(req, id) {
        return { reminders: deleteReminder(req.auth.id, parseReminderId(id)) };
    }
};
__decorate([
    Get(),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], RemindersController.prototype, "list", null);
__decorate([
    Post(),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], RemindersController.prototype, "create", null);
__decorate([
    Patch(':id'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], RemindersController.prototype, "toggle", null);
__decorate([
    Post(':id/log'),
    HttpCode(200),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], RemindersController.prototype, "log", null);
__decorate([
    Delete(':id'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], RemindersController.prototype, "remove", null);
RemindersController = __decorate([
    Roles('customer'),
    Controller('reminders')
], RemindersController);
export { RemindersController };
