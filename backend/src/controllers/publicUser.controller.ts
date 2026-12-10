import { Request, Response } from 'express';
import { PublicUserService } from '../services/publicUser.service';
import { successResponse, errorResponse } from '../utils/response';
import { publicUserRegisterSchema, publicUserUpdateSchema } from '../validators/schemas';

export class PublicUserController {
  static async register(req: Request, res: Response) {
    try {
      const validated = publicUserRegisterSchema.parse(req.body);
      const result = await PublicUserService.registerOrRetrieveProfile(validated);
      return successResponse(
        res,
        result.user,
        result.isReturning
          ? `Welcome back, ${result.user.fullName}! Your saved profile has been restored.`
          : `Profile saved! Welcome to MedPulse, ${result.user.fullName}.`,
        result.isReturning ? 200 : 201
      );
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to save profile', 400, error.errors);
    }
  }

  static async getProfile(req: Request, res: Response) {
    try {
      const id = req.params.id as string;
      const user = await PublicUserService.getProfileById(id);
      if (!user) {
        return errorResponse(res, 'User profile not found', 404);
      }
      return successResponse(res, user, 'User profile retrieved');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to fetch user profile', 500);
    }
  }

  static async updateProfile(req: Request, res: Response) {
    try {
      const id = req.params.id as string;
      const validated = publicUserUpdateSchema.parse(req.body);
      const updated = await PublicUserService.updateProfile(id, validated);
      return successResponse(res, updated, 'Profile updated successfully');
    } catch (error: any) {
      return errorResponse(res, error.message || 'Failed to update profile', 400, error.errors);
    }
  }
}
