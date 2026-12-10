import { Request, Response } from 'express';
import { BloodRequestService } from '../services/bloodRequest.service';
import { successResponse, errorResponse } from '../utils/response';
import {
  createBloodRequestSchema,
  updateBloodRequestStatusSchema,
} from '../validators/schemas';

export class BloodRequestController {
  static async create(req: Request, res: Response) {
    try {
      const validated = createBloodRequestSchema.parse(req.body);
      const result = await BloodRequestService.createBloodRequest(validated);
      return successResponse(
        res,
        result,
        `Emergency blood request #${result.bloodRequest.requestCode} broadcasted to ${result.broadcastStats.totalUsersNotified} registered user(s).`,
        201
      );
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to raise emergency blood request', 400, error.errors);
    }
  }

  static async list(req: Request, res: Response) {
    try {
      const { status, bloodGroup, search, requesterId } = req.query;
      const list = await BloodRequestService.listBloodRequests({
        status: status as string,
        bloodGroup: bloodGroup as string,
        search: search as string,
        requesterId: requesterId as string,
      });
      return successResponse(res, list, 'Emergency blood requests retrieved');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to fetch blood requests', 500);
    }
  }

  static async getById(req: Request, res: Response) {
    try {
      const id = req.params.id as string;
      const item = await BloodRequestService.getBloodRequestById(id);
      return successResponse(res, item, 'Emergency blood request details retrieved');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Blood request not found', 404);
    }
  }

  static async updateStatus(req: Request, res: Response) {
    try {
      const id = req.params.id as string;
      const validated = updateBloodRequestStatusSchema.parse(req.body);
      const isAdmin =
        Boolean(req.user) && ['SUPER_ADMIN', 'HOSPITAL_ADMIN'].includes(req.user!.role);

      const updated = await BloodRequestService.updateBloodRequestStatus(id, validated.status, {
        requesterId: validated.requesterId,
        isAdmin,
      });
      return successResponse(
        res,
        updated,
        `Blood request marked as ${updated.status}`
      );
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to update blood request status', 400, error.errors);
    }
  }

  static async getNotifications(req: Request, res: Response) {
    try {
      const userId = req.params.userId as string;
      const unreadOnly = req.query.unreadOnly === 'true';
      const data = await BloodRequestService.getUserNotifications(userId, unreadOnly);
      return successResponse(res, data, 'Notifications retrieved');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to fetch notifications', 500);
    }
  }

  static async markNotificationRead(req: Request, res: Response) {
    try {
      const id = req.params.id as string;
      const userId = (req.body?.userId || req.query.userId) as string;
      if (!userId) {
        return errorResponse(res, 'userId is required to mark notification as read', 400);
      }
      const updated = await BloodRequestService.markNotificationRead(id, userId);
      return successResponse(res, updated, 'Notification marked as read');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to mark notification as read', 400);
    }
  }

  static async markAllRead(req: Request, res: Response) {
    try {
      const userId = req.params.userId as string;
      const result = await BloodRequestService.markAllNotificationsRead(userId);
      return successResponse(res, result, 'All notifications marked as read');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to mark notifications as read', 400);
    }
  }
}
