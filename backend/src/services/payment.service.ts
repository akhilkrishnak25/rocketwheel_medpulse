import crypto from 'crypto';
import { ENV } from '../config/env';
import prisma from '../config/prisma';

export interface CreateOrderParams {
  appointmentId: string;
  amount: number; // in INR rupees
  currency?: string;
  receipt: string;
}

export class PaymentService {
  /**
   * Generates / creates Razorpay Order via Razorpay Orders REST API (or local order in demo/0-amount mode)
   */
  static async createOrder(params: CreateOrderParams) {
    const { appointmentId, amount, currency = 'INR', receipt } = params;
    if (ENV.PAYMENT_MODE === 'disabled') {
      throw new Error('Online payments are temporarily unavailable');
    }

    const amountInPaise = Math.round(amount * 100);
    const randomSuffix = crypto.randomBytes(8).toString('hex');

    if (amountInPaise <= 0) {
      return {
        orderId: `free_${randomSuffix}`,
        amount: 0,
        amountRupees: 0,
        currency,
        receipt,
        keyId: ENV.RAZORPAY_KEY_ID,
        appointmentId,
        mode: 'free' as const,
      };
    }

    if (ENV.PAYMENT_MODE === 'razorpay') {
      if (!ENV.RAZORPAY_KEY_ID || !ENV.RAZORPAY_KEY_SECRET) {
        throw new Error('Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are missing.');
      }

      const authHeader = Buffer.from(
        `${ENV.RAZORPAY_KEY_ID}:${ENV.RAZORPAY_KEY_SECRET}`
      ).toString('base64');

      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency,
          receipt: receipt.slice(0, 40),
          notes: {
            appointmentId,
          },
        }),
      });

      const data: any = await response.json().catch(() => ({}));
      if (!response.ok || !data?.id) {
        const errMsg =
          data?.error?.description ||
          data?.error?.reason ||
          `Razorpay order creation failed (HTTP ${response.status})`;
        throw new Error(errMsg);
      }

      return {
        orderId: data.id as string,
        amount: Number(data.amount ?? amountInPaise),
        amountRupees: amount,
        currency: (data.currency as string) || currency,
        receipt: (data.receipt as string) || receipt,
        keyId: ENV.RAZORPAY_KEY_ID,
        appointmentId,
        mode: 'razorpay' as const,
      };
    }

    // Demo / Sandbox simulated order
    const orderId = `order_${randomSuffix}`;

    return {
      orderId,
      amount: amountInPaise,
      amountRupees: amount,
      currency,
      receipt,
      keyId: ENV.RAZORPAY_KEY_ID,
      appointmentId,
      mode: 'demo' as const,
    };
  }

  /**
   * Verifies Razorpay Payment Signature
   * Signature is HMAC SHA256 of `${orderId}|${paymentId}` with RAZORPAY_KEY_SECRET
   */
  static verifySignature(params: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean {
    const { orderId, paymentId, signature } = params;
    if (ENV.PAYMENT_MODE === 'disabled') return false;

    // Calculate expected HMAC
    const expectedSignature = crypto
      .createHmac('sha256', ENV.RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    if (ENV.PAYMENT_MODE === 'demo') {
      return signature.startsWith('simulated_sig_') || signature.startsWith('test_sig_') || signature.startsWith('sig_');
    }

    if (expectedSignature.length !== signature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature));
  }

  /**
   * Verifies incoming webhook signature from Razorpay
   */
  static verifyWebhookSignature(bodyString: string, signature: string): boolean {
    if (ENV.PAYMENT_MODE !== 'razorpay' || !ENV.RAZORPAY_WEBHOOK_SECRET) return false;
    const expected = crypto
      .createHmac('sha256', ENV.RAZORPAY_WEBHOOK_SECRET)
      .update(bodyString)
      .digest('hex');

    if (!signature || expected.length !== signature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  }

  /**
   * Idempotent webhook handler for payments
   */
  static async handleWebhookEvent(event: any) {
    const eventType = event.event;
    const paymentEntity = event.payload?.payment?.entity;
    const orderId = paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;

    if (!orderId) {
      return { handled: false, reason: 'No order_id in event payload' };
    }

    // Find the appointment linked to this order
    const payment = await prisma.payment.findFirst({
      where: { razorpayOrderId: orderId },
      include: { appointment: true },
    });

    if (!payment) {
      return { handled: false, reason: 'Payment not found for orderId ' + orderId };
    }

    // Idempotency: if already SUCCESS, don't do anything
    if (payment.status === 'SUCCESS' && payment.appointment.status === 'CONFIRMED') {
      return { handled: true, status: 'ALREADY_PROCESSED' };
    }

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'SUCCESS',
          razorpayPaymentId: paymentId || payment.razorpayPaymentId,
        },
      });

      await prisma.appointment.update({
        where: { id: payment.appointmentId },
        data: { status: 'CONFIRMED' },
      });

      return { handled: true, status: 'CONFIRMED' };
    }

    if (eventType === 'payment.failed') {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          failureReason: paymentEntity?.error_description || 'Payment failed during checkout',
        },
      });

      return { handled: true, status: 'FAILED' };
    }

    return { handled: true, status: 'IGNORED_EVENT' };
  }
}
