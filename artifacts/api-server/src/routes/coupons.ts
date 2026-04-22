import { Router, type IRouter, type Request, type Response } from "express";
import { db, couponsTable, userProfilesTable, notificationsTable, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function generateCouponCode(length: number = 12): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

async function sendAdminEmailNotification(couponCode: string, amountUsd: string, userEmail: string | null) {
  try {
    const adminEmail = process.env.ADMIN_EMAIL ?? "admin@winwi.site";
    const smtpHost = process.env.SMTP_HOST;
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;

    if (!smtpHost || !smtpUser || !smtpPass) {
      logger.info({ couponCode, amountUsd, userEmail }, "Coupon redeemed (email skipped — SMTP not configured)");
      return;
    }

    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: parseInt(process.env.SMTP_PORT ?? "587"),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: smtpUser, pass: smtpPass },
    });

    await transporter.sendMail({
      from: `WinWi Platform <${smtpUser}>`,
      to: adminEmail,
      subject: `Coupon Redeemed: ${couponCode} ($${amountUsd})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; background: #1a1a2e; color: #e0e0e0; padding: 24px; border-radius: 12px;">
          <h2 style="color: #a78bfa; margin-top: 0;">Coupon Redeemed</h2>
          <table style="width: 100%; border-collapse: collapse;">
            <tr><td style="padding: 8px 0; color: #9ca3af;">Code</td><td style="padding: 8px 0; font-weight: bold; font-family: monospace; letter-spacing: 2px;">${couponCode}</td></tr>
            <tr><td style="padding: 8px 0; color: #9ca3af;">Amount</td><td style="padding: 8px 0; color: #34d399; font-weight: bold;">$${amountUsd}</td></tr>
            <tr><td style="padding: 8px 0; color: #9ca3af;">User</td><td style="padding: 8px 0;">${userEmail ?? "Unknown"}</td></tr>
            <tr><td style="padding: 8px 0; color: #9ca3af;">Time</td><td style="padding: 8px 0;">${new Date().toUTCString()}</td></tr>
          </table>
          <p style="margin-top: 16px; font-size: 12px; color: #6b7280;">WinWi Platform Admin Notification</p>
        </div>
      `,
    });

    logger.info({ couponCode, adminEmail }, "Coupon redemption email sent");
  } catch (err) {
    logger.error({ err, couponCode }, "Failed to send coupon redemption email");
  }
}

router.post("/coupons/redeem", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userId = req.user.id;
  const rawCode = String(req.body.code ?? "").trim().toUpperCase().replace(/\s/g, "");
  const clientIp = String(
    req.headers["x-forwarded-for"] ?? req.headers["cf-connecting-ip"] ?? req.socket?.remoteAddress ?? req.ip ?? ""
  ).split(",")[0].trim().replace(/^::ffff:/, "") || "unknown";

  if (!rawCode || rawCode.length < 10 || rawCode.length > 16) {
    res.status(400).json({ error: "Invalid coupon code format" });
    return;
  }

  const [profile] = await db.select().from(userProfilesTable).where(eq(userProfilesTable.userId, userId));
  if (!profile || profile.status === "banned") {
    res.status(403).json({ error: "Account is not eligible for coupon redemption" });
    return;
  }

  const [coupon] = await db.select().from(couponsTable).where(eq(couponsTable.code, rawCode));

  if (!coupon) {
    res.status(404).json({ error: "Coupon code not found" });
    return;
  }

  if (coupon.isRedeemed) {
    res.status(409).json({ error: "This coupon has already been used" });
    return;
  }

  await db.transaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(couponsTable)
      .where(eq(couponsTable.code, rawCode))
      .for("update");

    if (!fresh || fresh.isRedeemed) {
      throw new Error("ALREADY_REDEEMED");
    }

    await tx
      .update(couponsTable)
      .set({ isRedeemed: true, redeemedBy: userId, redeemedAt: new Date(), redeemedIp: clientIp })
      .where(eq(couponsTable.id, fresh.id));

    await tx
      .update(userProfilesTable)
      .set({
        balance: sql`${userProfilesTable.balance} + ${fresh.amountUsd}`,
        totalEarned: sql`${userProfilesTable.totalEarned} + ${fresh.amountUsd}`,
      })
      .where(eq(userProfilesTable.userId, userId));

    await tx.insert(notificationsTable).values({
      userId,
      title: "Coupon Redeemed",
      message: `Your coupon ${rawCode} was redeemed for $${parseFloat(fresh.amountUsd).toFixed(2)}.`,
      type: "reward",
    });
  }).catch((err) => {
    if (err.message === "ALREADY_REDEEMED") {
      res.status(409).json({ error: "This coupon has already been used" });
    } else {
      logger.error({ err }, "Coupon redemption transaction failed");
      res.status(500).json({ error: "Redemption failed. Please try again." });
    }
    throw err;
  });

  if (res.headersSent) return;

  const [user] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, userId));
  const amount = parseFloat(coupon.amountUsd).toFixed(2);
  sendAdminEmailNotification(rawCode, amount, user?.email ?? null);

  logger.info({ couponCode: rawCode, userId, amount }, "Coupon redeemed successfully");
  res.json({ success: true, amount, message: `$${amount} has been added to your balance!` });
});

export default router;
