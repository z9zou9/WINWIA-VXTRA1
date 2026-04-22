import { Router, type IRouter, type Request, type Response } from "express";
import type { AuthUser } from "@workspace/api-zod";
import { logger } from "../lib/logger";
import { getAllSettings, setCfg } from "../lib/config.js";
import {
  db,
  usersTable,
  userProfilesTable,
  offersTable,
  offerClicksTable,
  conversionsTable,
  withdrawalsTable,
  fraudEventsTable,
  adminLogsTable,
  notificationsTable,
  platformSettingsTable,
  offerwallNetworksTable,
  aiBatchAnalysisTable,
  builtinNetworkSettingsTable,
  bannedWalletsTable,
  couponsTable,
  offerwallSessionsTable,
} from "@workspace/db";
import { eq, count, desc, and, sql, or, ilike, inArray, gte } from "drizzle-orm";
import { runBatchAnalysis } from "../lib/intelligence.js";
import { sendPushToAll, sendPushToUser } from "./push.js";

const router: IRouter = Router();

async function requireAdmin(req: Request, res: Response): Promise<AuthUser | null> {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const adminUser: AuthUser = req.user;
  const [profile] = await db
    .select()
    .from(userProfilesTable)
    .where(eq(userProfilesTable.userId, adminUser.id));
  if (!profile?.isAdmin) {
    res.status(403).json({ error: "Forbidden" });
    return null;
  }
  return adminUser;
}

router.get("/admin/stats", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const [totalUsersResult] = await db.select({ value: count() }).from(usersTable);
  const [activeUsersResult] = await db
    .select({ value: count() })
    .from(userProfilesTable)
    .where(eq(userProfilesTable.status, "active"));
  const [totalOffersResult] = await db.select({ value: count() }).from(offersTable);
  const [totalConversionsResult] = await db.select({ value: count() }).from(conversionsTable).where(eq(conversionsTable.status, "completed"));
  const [pendingWithdrawalsResult] = await db.select({ value: count() }).from(withdrawalsTable).where(eq(withdrawalsTable.status, "pending"));
  const [fraudAlertsResult] = await db.select({ value: count() }).from(fraudEventsTable).where(eq(fraudEventsTable.resolved, false));

  const totalRevenueResult = await db
    .select({ total: sql`COALESCE(SUM(${conversionsTable.amount}), 0)` })
    .from(conversionsTable)
    .where(eq(conversionsTable.status, "completed"));

  const totalRevenue = parseFloat(String(totalRevenueResult[0]?.total ?? 0));

  res.json({
    totalUsers: totalUsersResult.value,
    activeUsers: activeUsersResult.value,
    totalOffers: totalOffersResult.value,
    totalConversions: totalConversionsResult.value,
    totalRevenue,
    pendingWithdrawals: pendingWithdrawalsResult.value,
    fraudAlerts: fraudAlertsResult.value,
  });
});

router.get("/admin/users", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const search = req.query.search as string | undefined;
  const statusFilter = req.query.status as string | undefined;

  const whereConditions = [];
  if (search) {
    whereConditions.push(
      or(
        ilike(usersTable.email, `%${search}%`),
        ilike(usersTable.firstName, `%${search}%`),
        ilike(usersTable.lastName, `%${search}%`)
      )
    );
  }
  if (statusFilter) {
    whereConditions.push(eq(userProfilesTable.status, statusFilter as "active" | "warned" | "banned"));
  }

  const whereClause = whereConditions.length > 0 ? and(...whereConditions) : undefined;

  const [users, [{ value: total }]] = await Promise.all([
    db
      .select({
        id: usersTable.id,
        email: usersTable.email,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        createdAt: usersTable.createdAt,
        balance: userProfilesTable.balance,
        totalEarned: userProfilesTable.totalEarned,
        totalWithdrawn: userProfilesTable.totalWithdrawn,
        status: userProfilesTable.status,
        riskScore: userProfilesTable.riskScore,
        isAdmin: userProfilesTable.isAdmin,
      })
      .from(usersTable)
      .leftJoin(userProfilesTable, eq(usersTable.id, userProfilesTable.userId))
      .where(whereClause)
      .orderBy(desc(usersTable.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(usersTable)
      .leftJoin(userProfilesTable, eq(usersTable.id, userProfilesTable.userId))
      .where(whereClause),
  ]);

  res.json({
    items: users.map((u) => ({
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      balance: parseFloat(String(u.balance ?? "0")),
      totalEarned: parseFloat(String(u.totalEarned ?? "0")),
      totalWithdrawn: parseFloat(String(u.totalWithdrawn ?? "0")),
      status: u.status ?? "active",
      riskScore: u.riskScore ?? 0,
      isAdmin: u.isAdmin ?? false,
      createdAt: u.createdAt,
    })),
    total,
    page,
    limit,
  });
});

router.put("/admin/users/:userId/status", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const userId = String(req.params.userId);
  const { status } = req.body;

  if (userId === adminUser.id && status !== "active") {
    res.status(400).json({ error: "You cannot ban or warn your own account" });
    return;
  }

  const validStatuses = ["active", "warned", "banned"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  await db
    .update(userProfilesTable)
    .set({ status })
    .where(eq(userProfilesTable.userId, userId));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "update_user_status",
    targetId: userId,
    targetType: "user",
    details: { status, note: req.body.note },
  });

  if (status === "banned") {
    await db.insert(notificationsTable).values({
      userId,
      title: "Account Suspended",
      message: "Your account has been suspended. Please contact support for assistance.",
      type: "error",
    });
  } else if (status === "warned") {
    await db.insert(notificationsTable).values({
      userId,
      title: "Account Warning",
      message: "Your account has received a warning. Please review our terms of service.",
      type: "warning",
    });
  }

  const [user] = await db.select({
    id: usersTable.id,
    email: usersTable.email,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    createdAt: usersTable.createdAt,
    balance: userProfilesTable.balance,
    status: userProfilesTable.status,
    riskScore: userProfilesTable.riskScore,
    isAdmin: userProfilesTable.isAdmin,
  }).from(usersTable)
    .leftJoin(userProfilesTable, eq(usersTable.id, userProfilesTable.userId))
    .where(eq(usersTable.id, userId));

  res.json({
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    balance: parseFloat(String(user.balance ?? "0")),
    status: user.status ?? "active",
    riskScore: user.riskScore ?? 0,
    isAdmin: user.isAdmin ?? false,
    createdAt: user.createdAt,
  });
});

router.post("/admin/users/:userId/adjust-balance", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const userId = String(req.params.userId);
  const { amount, note } = req.body;
  const parsedAmount = parseFloat(amount);

  if (isNaN(parsedAmount) || parsedAmount === 0) {
    res.status(400).json({ error: "Invalid amount" });
    return;
  }

  const [updated] = await db
    .update(userProfilesTable)
    .set({
      balance: sql`${userProfilesTable.balance} + ${parsedAmount}`,
      totalEarned: parsedAmount > 0
        ? sql`${userProfilesTable.totalEarned} + ${parsedAmount}`
        : userProfilesTable.totalEarned,
    })
    .where(
      parsedAmount < 0
        ? sql`${userProfilesTable.userId} = ${userId} AND CAST(${userProfilesTable.balance} AS NUMERIC) >= ${Math.abs(parsedAmount)}`
        : eq(userProfilesTable.userId, userId)
    )
    .returning();

  if (!updated) {
    res.status(400).json({ error: "User not found or insufficient balance" });
    return;
  }

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: parsedAmount > 0 ? "add_balance" : "deduct_balance",
    targetId: userId,
    targetType: "user",
    details: { amount: parsedAmount, note: note ?? null },
  });

  await db.insert(notificationsTable).values({
    userId,
    title: parsedAmount > 0 ? "Points Added" : "Points Deducted",
    message: parsedAmount > 0
      ? `An admin has added $${parsedAmount.toFixed(2)} to your account.${note ? ` Note: ${note}` : ""}`
      : `An admin has deducted $${Math.abs(parsedAmount).toFixed(2)} from your account.${note ? ` Reason: ${note}` : ""}`,
    type: parsedAmount > 0 ? "success" : "warning",
  });

  res.json({
    balance: parseFloat(String(updated.balance ?? "0")),
    totalEarned: parseFloat(String(updated.totalEarned ?? "0")),
  });
});

router.get("/admin/offers", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;

  const items = await db.select().from(offersTable).limit(limit).offset(offset).orderBy(desc(offersTable.createdAt));
  const [{ value: total }] = await db.select({ value: count() }).from(offersTable);

  res.json({
    items: items.map(formatOffer),
    total,
    page,
    limit,
  });
});

router.post("/admin/offers", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { title, description, category, payout, imageUrl, offerUrl, difficulty, estimatedTime, isActive } = req.body;
  if (!title || !description || !category || !payout || !offerUrl) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }

  const [offer] = await db.insert(offersTable).values({
    title,
    description,
    category,
    payout: String(payout),
    imageUrl: imageUrl ?? null,
    offerUrl,
    difficulty: difficulty ?? "medium",
    estimatedTime: estimatedTime ?? null,
    isActive: isActive !== false,
  }).returning();

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "create_offer",
    targetId: String(offer.id),
    targetType: "offer",
    details: { title },
  });

  res.status(201).json(formatOffer(offer));
});

router.put("/admin/offers/:offerId", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const offerId = parseInt(String(req.params.offerId));
  const updates: Partial<typeof offersTable.$inferInsert> = {};

  if (req.body.title !== undefined) updates.title = req.body.title;
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (req.body.category !== undefined) updates.category = req.body.category;
  if (req.body.payout !== undefined) updates.payout = String(req.body.payout);
  if (req.body.imageUrl !== undefined) updates.imageUrl = req.body.imageUrl;
  if (req.body.offerUrl !== undefined) updates.offerUrl = req.body.offerUrl;
  if (req.body.difficulty !== undefined) updates.difficulty = req.body.difficulty;
  if (req.body.estimatedTime !== undefined) updates.estimatedTime = req.body.estimatedTime;
  if (req.body.isActive !== undefined) updates.isActive = req.body.isActive;

  const [offer] = await db
    .update(offersTable)
    .set(updates)
    .where(eq(offersTable.id, offerId))
    .returning();

  if (!offer) {
    res.status(404).json({ error: "Offer not found" });
    return;
  }

  res.json(formatOffer(offer));
});

router.delete("/admin/offers/:offerId", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const offerId = parseInt(String(req.params.offerId));
  await db.delete(offersTable).where(eq(offersTable.id, offerId));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "delete_offer",
    targetId: String(offerId),
    targetType: "offer",
    details: {},
  });

  res.json({ success: true });
});

router.get("/admin/withdrawals", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const statusFilter = req.query.status as string | undefined;

  const conditions = statusFilter ? [eq(withdrawalsTable.status, statusFilter)] : [];

  const items = await db
    .select({
      id: withdrawalsTable.id,
      userId: withdrawalsTable.userId,
      userEmail: usersTable.email,
      amount: withdrawalsTable.amount,
      method: withdrawalsTable.method,
      address: withdrawalsTable.address,
      status: withdrawalsTable.status,
      adminNote: withdrawalsTable.adminNote,
      createdAt: withdrawalsTable.createdAt,
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(withdrawalsTable.userId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(withdrawalsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(withdrawalsTable).where(and(...conditions));

  res.json({
    items: items.map((w) => ({
      ...w,
      amount: parseFloat(String(w.amount)),
    })),
    total,
    page,
    limit,
  });
});

router.put("/admin/withdrawals/:withdrawalId/status", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  const { status, note } = req.body;

  const validStatuses = ["approved", "rejected"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  const withdrawal = await db.transaction(async (tx) => {
    const [w] = await tx
      .update(withdrawalsTable)
      .set({ status, adminNote: note ?? null })
      .where(eq(withdrawalsTable.id, withdrawalId))
      .returning();

    if (!w) return null;

    if (status === "rejected") {
      const amount = parseFloat(String(w.amount));
      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${amount}`,
        totalWithdrawn: sql`GREATEST(CAST(${userProfilesTable.totalWithdrawn} AS NUMERIC) - ${amount}, 0)`,
      }).where(eq(userProfilesTable.userId, w.userId));
    }

    return w;
  });

  if (!withdrawal) {
    res.status(404).json({ error: "Withdrawal not found" });
    return;
  }

  if (status === "rejected") {
    const amount = parseFloat(String(withdrawal.amount));
    await db.insert(notificationsTable).values({
      userId: withdrawal.userId,
      title: "Withdrawal Rejected",
      message: `Your withdrawal of $${amount.toFixed(2)} was rejected. ${note ? `Reason: ${note}` : ""}`,
      type: "error",
    });
  } else if (status === "approved") {
    await db.insert(notificationsTable).values({
      userId: withdrawal.userId,
      title: "Withdrawal Approved",
      message: `Your withdrawal of $${parseFloat(String(withdrawal.amount)).toFixed(2)} has been approved and is being processed.`,
      type: "success",
    });
  }

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "update_withdrawal_status",
    targetId: String(withdrawalId),
    targetType: "withdrawal",
    details: { status, note },
  });

  res.json({
    ...withdrawal,
    amount: parseFloat(String(withdrawal.amount)),
  });
});

router.get("/admin/conversions", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const statusFilter = req.query.status as string | undefined;

  const conditions = statusFilter ? [eq(conversionsTable.status, statusFilter)] : [];

  const items = await db
    .select({
      id: conversionsTable.id,
      clickId: conversionsTable.clickId,
      userId: conversionsTable.userId,
      offerId: conversionsTable.offerId,
      offerTitle: offersTable.title,
      amount: conversionsTable.amount,
      status: conversionsTable.status,
      createdAt: conversionsTable.createdAt,
    })
    .from(conversionsTable)
    .leftJoin(offersTable, eq(conversionsTable.offerId, offersTable.id))
    .where(and(...conditions))
    .orderBy(desc(conversionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(conversionsTable).where(and(...conditions));

  res.json({
    items: items.map((c) => ({
      ...c,
      amount: parseFloat(String(c.amount)),
      offerTitle: c.offerTitle ?? "Unknown Offer",
    })),
    total,
    page,
    limit,
  });
});

// ── Live Offers ───────────────────────────────────────────────────────────────
router.get("/admin/live-offers", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const period = (req.query.period as string) ?? "all";
  const page   = Math.max(0, parseInt(String(req.query.page ?? "0")) || 0);
  const limit  = 50;
  const offset = page * limit;

  const sinceSql = period === "7d"
    ? sql`AND c.created_at >= NOW() - INTERVAL '7 days'`
    : period === "30d"
    ? sql`AND c.created_at >= NOW() - INTERVAL '30 days'`
    : sql``;

  const rows = await db.execute(sql`
    SELECT
      c.id,
      c.amount::float                                                                          AS amount,
      c.status,
      c.created_at,
      COALESCE(o.title, c.postback_data->>'offer_name', c.postback_data->>'offername', 'Unknown Offer') AS offer_name,
      COALESCE(c.postback_data->>'source', 'unknown')                                         AS source,
      COALESCE(n.name, c.postback_data->>'source', 'Unknown')                                 AS network_name,
      COALESCE(u.first_name || ' ' || u.last_name, u.first_name, u.last_name, u.email, 'Unknown User') AS user_display,
      u.email                                                                                  AS user_email
    FROM conversions c
    LEFT JOIN offers o          ON o.id = c.offer_id
    LEFT JOIN users u           ON u.id = c.user_id
    LEFT JOIN offerwall_networks n ON LOWER(n.key) = LOWER(COALESCE(c.postback_data->>'source', ''))
    WHERE c.status = 'completed'
      ${sinceSql}
    ORDER BY c.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `);

  const [{ total }] = (await db.execute(sql`
    SELECT COUNT(*)::int AS total FROM conversions c
    WHERE c.status = 'completed' ${sinceSql}
  `)).rows as [{ total: number }];

  res.json({ conversions: rows.rows, total, page, limit, period });
});

router.get("/admin/wallet-lookup", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const address = (req.query.address as string ?? "").trim();
  if (!address) {
    res.status(400).json({ error: "address is required" });
    return;
  }

  // 1. Find all users who have any withdrawal with this address
  const userRows = await db.execute(sql`
    SELECT DISTINCT w.user_id, u.email
    FROM withdrawals w
    LEFT JOIN users u ON u.id = w.user_id
    WHERE LOWER(w.address) = LOWER(${address})
  `);

  if (!userRows.rows.length) {
    res.json({ users: [], pendingWithdrawals: [], completedOffers: [], totalPendingPayout: 0 });
    return;
  }

  const userIds = userRows.rows.map((r: any) => r.user_id as string);
  const users   = userRows.rows.map((r: any) => ({ id: r.user_id, email: r.email }));

  // 2. Pending WITHDRAWALS (pending payouts) for these users
  const withdrawalRows = await db.execute(sql`
    SELECT
      w.id,
      w.user_id,
      u.email,
      w.amount::float   AS amount,
      w.method,
      w.created_at
    FROM withdrawals w
    LEFT JOIN users u ON u.id = w.user_id
    WHERE w.user_id = ANY(${sql.raw(`ARRAY['${userIds.join("','")}']`)})
      AND w.status = 'pending'
    ORDER BY w.amount DESC
  `);

  const totalPendingPayout = (withdrawalRows.rows as any[]).reduce((s: number, r: any) => s + Number(r.amount), 0);

  // Only show offer breakdowns when there are actually pending withdrawals
  // These are the completed conversions (credited offers) that make up the pending payout
  let offerRows: any = { rows: [] };
  if (withdrawalRows.rows.length > 0) {
    // Get the earliest pending withdrawal date to bound the conversions
    const earliestWithdrawal = (withdrawalRows.rows as any[]).reduce((min: string, r: any) =>
      !min || r.created_at < min ? r.created_at : min, "");

    offerRows = await db.execute(sql`
      SELECT
        COALESCE(
          o.title,
          c.postback_data->>'offer_name',
          c.postback_data->>'offername',
          'Unknown Offer'
        )                                               AS offer_name,
        COALESCE(c.postback_data->>'source', 'unknown') AS source,
        COUNT(*)::int                                   AS times_done,
        SUM(c.amount)::float                            AS total_amount
      FROM conversions c
      LEFT JOIN offers o ON o.id = c.offer_id
      WHERE c.user_id = ANY(${sql.raw(`ARRAY['${userIds.join("','")}']`)})
        AND c.status = 'completed'
        AND c.created_at <= ${earliestWithdrawal}::timestamptz
      GROUP BY offer_name, source
      ORDER BY total_amount DESC
    `);
  }

  const totalOffersValue = (offerRows.rows as any[]).reduce((s: number, r: any) => s + Number(r.total_amount), 0);

  res.json({
    users,
    pendingWithdrawals: withdrawalRows.rows,
    pendingOffers: offerRows.rows,
    totalPendingPayout,
    totalOffersValue,
  });
});

router.get("/admin/analytics", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const period = (req.query.period as string) ?? "30d";
  const days = period === "7d" ? 7 : period === "90d" ? 90 : 30;

  const since = new Date();
  since.setDate(since.getDate() - days);

  const [totalRevResult] = await db
    .select({ total: sql`COALESCE(SUM(${conversionsTable.amount}), 0)` })
    .from(conversionsTable)
    .where(and(eq(conversionsTable.status, "completed"), sql`${conversionsTable.createdAt} >= ${since}`));

  const [totalUsersResult] = await db.select({ value: count() }).from(usersTable);
  const [totalConversionsResult] = await db.select({ value: count() }).from(conversionsTable).where(and(eq(conversionsTable.status, "completed"), sql`${conversionsTable.createdAt} >= ${since}`));
  const [totalWithdrawalsResult] = await db
    .select({ total: sql`COALESCE(SUM(${withdrawalsTable.amount}), 0)` })
    .from(withdrawalsTable)
    .where(and(eq(withdrawalsTable.status, "approved"), sql`${withdrawalsTable.createdAt} >= ${since}`));

  const dailyRevRows = await db
    .select({
      date: sql<string>`DATE(${conversionsTable.createdAt})::text`,
      revenue: sql<string>`COALESCE(SUM(${conversionsTable.amount}), 0)`,
      conversions: sql<number>`COUNT(*)`,
    })
    .from(conversionsTable)
    .where(and(eq(conversionsTable.status, "completed"), sql`${conversionsTable.createdAt} >= ${since}`))
    .groupBy(sql`DATE(${conversionsTable.createdAt})`);

  const dailyUserRows = await db
    .select({
      date: sql<string>`DATE(${usersTable.createdAt})::text`,
      newUsers: sql<number>`COUNT(*)`,
    })
    .from(usersTable)
    .where(sql`${usersTable.createdAt} >= ${since}`)
    .groupBy(sql`DATE(${usersTable.createdAt})`);

  const revByDate = new Map(dailyRevRows.map((r) => [r.date, { revenue: parseFloat(r.revenue), conversions: Number(r.conversions) }]));
  const usersByDate = new Map(dailyUserRows.map((r) => [r.date, Number(r.newUsers)]));

  const dailyStats = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];
    const rev = revByDate.get(dateStr) ?? { revenue: 0, conversions: 0 };
    dailyStats.push({
      date: dateStr,
      revenue: rev.revenue,
      conversions: rev.conversions,
      newUsers: usersByDate.get(dateStr) ?? 0,
    });
  }

  res.json({
    period,
    totalRevenue: parseFloat(String(totalRevResult.total ?? 0)),
    totalUsers: totalUsersResult.value,
    totalConversions: totalConversionsResult.value,
    totalWithdrawals: parseFloat(String(totalWithdrawalsResult?.total ?? 0)),
    dailyStats,
  });
});

router.get("/admin/fraud", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;

  const items = await db
    .select({
      id: fraudEventsTable.id,
      userId: fraudEventsTable.userId,
      userEmail: usersTable.email,
      type: fraudEventsTable.type,
      severity: fraudEventsTable.severity,
      details: fraudEventsTable.details,
      resolved: fraudEventsTable.resolved,
      createdAt: fraudEventsTable.createdAt,
    })
    .from(fraudEventsTable)
    .leftJoin(usersTable, eq(fraudEventsTable.userId, usersTable.id))
    .orderBy(desc(fraudEventsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(fraudEventsTable);

  res.json({ items, total, page, limit });
});

router.get("/admin/logs", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;

  const items = await db
    .select({
      id: adminLogsTable.id,
      adminId: adminLogsTable.adminId,
      adminEmail: usersTable.email,
      action: adminLogsTable.action,
      targetId: adminLogsTable.targetId,
      targetType: adminLogsTable.targetType,
      details: adminLogsTable.details,
      createdAt: adminLogsTable.createdAt,
    })
    .from(adminLogsTable)
    .leftJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(adminLogsTable);

  res.json({ items, total, page, limit });
});

router.get("/admin/traffic", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const daysParam = parseInt(String(req.query.days ?? "30"));
  const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;

  const since = new Date();
  since.setDate(since.getDate() - days);

  const [
    totalSessionsResult,
    totalCompletedResult,
    totalPendingResult,
    dailySessionRows,
    dailyConversionRows,
    networkBreakdownRows,
  ] = await Promise.all([
    // Total offerwall opens (sessions) = "clicks"
    db.select({ value: count() })
      .from(offerwallSessionsTable)
      .where(gte(offerwallSessionsTable.createdAt, since)),

    // Total completed conversions
    db.select({ value: count() })
      .from(conversionsTable)
      .where(and(gte(conversionsTable.createdAt, since), eq(conversionsTable.status, "completed"))),

    // Total pending conversions
    db.select({ value: count() })
      .from(conversionsTable)
      .where(and(gte(conversionsTable.createdAt, since), eq(conversionsTable.status, "pending"))),

    // Daily sessions (offerwall opens = clicks)
    db.select({
      date: sql<string>`DATE(${offerwallSessionsTable.createdAt})::text`,
      clicks: sql<number>`COUNT(*)`,
    })
      .from(offerwallSessionsTable)
      .where(gte(offerwallSessionsTable.createdAt, since))
      .groupBy(sql`DATE(${offerwallSessionsTable.createdAt})`),

    // Daily conversions (completed + pending)
    db.select({
      date: sql<string>`DATE(${conversionsTable.createdAt})::text`,
      completed: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'completed' THEN 1 ELSE 0 END)`,
      pending: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'pending' THEN 1 ELSE 0 END)`,
    })
      .from(conversionsTable)
      .where(gte(conversionsTable.createdAt, since))
      .groupBy(sql`DATE(${conversionsTable.createdAt})`),

    // Network breakdown — conversions by source
    db.select({
      network: sql<string>`COALESCE(${conversionsTable.postbackData}->>'source', 'unknown')`,
      completed: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'completed' THEN 1 ELSE 0 END)`,
      pending: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'pending' THEN 1 ELSE 0 END)`,
      total: sql<number>`COUNT(*)`,
    })
      .from(conversionsTable)
      .where(gte(conversionsTable.createdAt, since))
      .groupBy(sql`COALESCE(${conversionsTable.postbackData}->>'source', 'unknown')`),
  ]);

  const totalClicks = Number(totalSessionsResult[0]?.value ?? 0);
  const totalCompleted = Number(totalCompletedResult[0]?.value ?? 0);
  const totalPending = Number(totalPendingResult[0]?.value ?? 0);

  const sessionsByDate = new Map(dailySessionRows.map((r) => [r.date, Number(r.clicks)]));
  const convByDate = new Map(dailyConversionRows.map((r) => [r.date, {
    completed: Number(r.completed),
    pending: Number(r.pending),
  }]));

  const dailyStats = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0]!;
    const clicks = sessionsByDate.get(dateStr) ?? 0;
    const conv = convByDate.get(dateStr) ?? { completed: 0, pending: 0 };
    const conversionRate = clicks > 0 ? ((conv.completed / clicks) * 100).toFixed(1) : "0.0";
    dailyStats.push({ date: dateStr, clicks, ...conv, conversionRate: parseFloat(conversionRate) });
  }

  const conversionRate = totalClicks > 0
    ? ((totalCompleted / totalClicks) * 100).toFixed(1)
    : "0.0";

  const networkStats = networkBreakdownRows
    .map((r) => ({
      network: r.network,
      completed: Number(r.completed),
      pending: Number(r.pending),
      total: Number(r.total),
    }))
    .sort((a, b) => b.total - a.total);

  res.json({
    totalClicks,
    totalStarted: totalPending,
    totalCompleted,
    totalPending,
    conversionRate: parseFloat(conversionRate),
    daily: dailyStats,
    networkStats,
  });
});

// ── Offerwall Rates ──────────────────────────────────────────────────────────

const OFFERWALL_RATE_KEY = "offerwall_rates";
const DEFAULT_RATES: Record<string, number> = { flexwall: 100, adtowall: 100, playtime: 100, zadfly: 100, offery: 100, pixylabs: 100, adswedmedia: 100, ovnix: 100, clickwall: 100 };

router.get("/admin/offerwall-rates", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, OFFERWALL_RATE_KEY));
  // Merge DEFAULT_RATES with DB values so new networks always have a sane default
  const dbRates = (row?.value ?? {}) as Record<string, number>;
  const rates = { ...DEFAULT_RATES, ...dbRates };
  res.json(rates);
});

router.put("/admin/offerwall-rates", async (req: Request, res: Response) => {
  logger.info({ body: req.body }, "PUT /admin/offerwall-rates received");
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  try {
    // Read existing rates first so we never wipe networks not shown in the UI
    const [existing] = await db
      .select()
      .from(platformSettingsTable)
      .where(eq(platformSettingsTable.key, OFFERWALL_RATE_KEY));
    const existingRates = (existing?.value ?? {}) as Record<string, number>;

    const incoming = req.body as Record<string, unknown>;
    const incomingRates: Record<string, number> = {};
    for (const [k, v] of Object.entries(incoming)) {
      const n = Number(v);
      if (!isNaN(n) && n >= 0 && n <= 100) incomingRates[k] = n;
    }

    // Merge: existing DB rates are the base; incoming admin changes override them
    const rates = { ...existingRates, ...incomingRates };

    logger.info({ rates }, "Saving offerwall rates");

    await db
      .insert(platformSettingsTable)
      .values({ key: OFFERWALL_RATE_KEY, value: rates })
      .onConflictDoUpdate({
        target: platformSettingsTable.key,
        set: { value: rates },
      });

    await db.insert(adminLogsTable).values({
      adminId: admin.id,
      action: "update_offerwall_rates",
      targetType: "platform_settings",
      details: rates,
    });

    logger.info({ rates }, "Offerwall rates saved successfully");
    res.json({ success: true, rates });
  } catch (err) {
    logger.error({ err }, "Failed to save offerwall rates");
    res.status(500).json({ error: "Failed to save rates" });
  }
});

// ── Point Discount / Withdrawal Fee ──────────────────────────────────────────

const POINT_DISCOUNT_KEY = "point_discount_pct";

router.get("/admin/point-discount", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, POINT_DISCOUNT_KEY));
  const discountPct = typeof row?.value === "number" ? row.value : 0;
  res.json({ discountPct });
});

router.put("/admin/point-discount", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const { discountPct } = req.body as { discountPct?: unknown };
  const n = Number(discountPct);
  if (isNaN(n) || n < 0 || n > 50) {
    res.status(400).json({ error: "discountPct must be between 0 and 50" });
    return;
  }
  await db
    .insert(platformSettingsTable)
    .values({ key: POINT_DISCOUNT_KEY, value: n })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: n },
    });
  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "update_point_discount",
    targetType: "platform_settings",
    details: { discountPct: n },
  });
  logger.info({ discountPct: n, adminId: admin.id }, "Point discount updated");
  res.json({ discountPct: n });
});

// ── Offerwall Networks (dynamic) ─────────────────────────────────────────────

router.get("/admin/networks", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const networks = await db.select().from(offerwallNetworksTable).orderBy(offerwallNetworksTable.sortOrder, offerwallNetworksTable.createdAt);
  res.json(networks);
});

router.post("/admin/networks", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const { key, name, logoData, accentColor, iframeUrlTemplate, apiKey, sortOrder, type, config } = req.body as Record<string, unknown>;

  const networkType = String(type ?? "iframe");
  const networkConfig = (config && typeof config === "object") ? config as Record<string, unknown> : {};

  if (!key || !name) {
    res.status(400).json({ error: "key and name are required" });
    return;
  }

  if (networkType === "iframe" && !iframeUrlTemplate && !networkConfig.iframeUrl) {
    res.status(400).json({ error: "Offerwall URL is required for iframe type" });
    return;
  }

  const slug = String(key).toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  const resolvedIframeUrl = String(iframeUrlTemplate ?? networkConfig.iframeUrl ?? "");

  try {
    const [network] = await db.insert(offerwallNetworksTable).values({
      key: slug,
      name: String(name),
      logoData: logoData ? String(logoData) : null,
      accentColor: accentColor ? String(accentColor) : "#6366f1",
      iframeUrlTemplate: resolvedIframeUrl,
      apiKey: apiKey ? String(apiKey) : null,
      type: networkType,
      config: networkConfig,
      sortOrder: sortOrder ? parseInt(String(sortOrder)) : 0,
      isActive: true,
    }).returning();

    await db.insert(adminLogsTable).values({
      adminId: admin.id,
      action: "create_offerwall_network",
      targetId: String(network.id),
      targetType: "offerwall_network",
      details: { key: slug, name, type: networkType },
    });

    res.json(network);
  } catch (err: unknown) {
    const msg = (err as Error).message ?? "";
    if (msg.includes("unique")) {
      res.status(409).json({ error: `A network with key "${slug}" already exists` });
    } else {
      logger.error({ err }, "Failed to create offerwall network");
      res.status(500).json({ error: "Failed to create network" });
    }
  }
});

router.put("/admin/networks/:id", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { name, logoData, accentColor, iframeUrlTemplate, apiKey, isActive, sortOrder, type, config } = req.body as Record<string, unknown>;

  const updates: Partial<typeof offerwallNetworksTable.$inferInsert> = {};
  if (name !== undefined) updates.name = String(name);
  if (logoData !== undefined) updates.logoData = logoData ? String(logoData) : null;
  if (accentColor !== undefined) updates.accentColor = String(accentColor);
  if (iframeUrlTemplate !== undefined) updates.iframeUrlTemplate = String(iframeUrlTemplate);
  if (apiKey !== undefined) updates.apiKey = apiKey ? String(apiKey) : null;
  if (isActive !== undefined) updates.isActive = Boolean(isActive);
  if (sortOrder !== undefined) updates.sortOrder = parseInt(String(sortOrder));
  if (type !== undefined) updates.type = String(type);
  if (config !== undefined && typeof config === "object" && config !== null) updates.config = config as Record<string, unknown>;

  const [updated] = await db.update(offerwallNetworksTable).set(updates).where(eq(offerwallNetworksTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Network not found" }); return; }
  res.json(updated);
});

router.delete("/admin/networks/:id", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [deleted] = await db.delete(offerwallNetworksTable).where(eq(offerwallNetworksTable.id, id)).returning();
  if (!deleted) { res.status(404).json({ error: "Network not found" }); return; }

  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "delete_offerwall_network",
    targetId: String(id),
    targetType: "offerwall_network",
    details: { key: deleted.key, name: deleted.name },
  });

  res.json({ success: true });
});

// ── Built-in Offerwall Network Settings ──────────────────────────────────────

const BUILTIN_NETWORKS = [
  { key: "adtowall",    name: "AdTowall",     color: "#06b6d4" },
  { key: "pixylabs",    name: "Pixylabs",     color: "#f97316" },
  { key: "offery",      name: "Offery",       color: "#00f0c8" },
  { key: "playtime",    name: "Playtime Ads", color: "#9333ea" },
  { key: "ovnix",       name: "Ovnix",        color: "#00c4b8" },
  { key: "zadfly",      name: "Zadfly",       color: "#f59e0b" },
  { key: "adswedmedia", name: "Adswedmedia",  color: "#00aaff" },
  { key: "taskwall",    name: "Taskwall",     color: "#3b82f6" },
  { key: "upwall",      name: "UpWall",       color: "#00b4ff" },
  { key: "flexwall",    name: "FlexWall",     color: "#ffcc00" },
  { key: "mmwall",      name: "MM Wall",      color: "#a855f7" },
];

router.get("/admin/builtin-networks", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const rows = await db.select().from(builtinNetworkSettingsTable);
  const settingsMap = Object.fromEntries(rows.map(r => [r.key, r]));
  const networks = BUILTIN_NETWORKS.map((n, i) => ({
    ...n,
    isVisible: settingsMap[n.key]?.isVisible ?? true,
    sortOrder: settingsMap[n.key]?.sortOrder ?? (i + 1),
  })).sort((a, b) => a.sortOrder - b.sortOrder);
  res.json(networks);
});

router.put("/admin/builtin-networks/:key/toggle", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const { key } = req.params;
  if (!BUILTIN_NETWORKS.find(n => n.key === key)) {
    res.status(404).json({ error: "Network not found" }); return;
  }
  const [existing] = await db.select().from(builtinNetworkSettingsTable).where(eq(builtinNetworkSettingsTable.key, key));
  const newVisible = !(existing?.isVisible ?? true);
  await db.insert(builtinNetworkSettingsTable)
    .values({ key, isVisible: newVisible, sortOrder: existing?.sortOrder ?? 0 })
    .onConflictDoUpdate({ target: builtinNetworkSettingsTable.key, set: { isVisible: newVisible } });
  res.json({ key, isVisible: newVisible });
});

router.put("/admin/builtin-networks/reorder", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const { order } = req.body as { order: string[] };
  if (!Array.isArray(order)) { res.status(400).json({ error: "order must be an array" }); return; }
  for (let i = 0; i < order.length; i++) {
    const key = order[i];
    await db.insert(builtinNetworkSettingsTable)
      .values({ key, isVisible: true, sortOrder: i + 1 })
      .onConflictDoUpdate({ target: builtinNetworkSettingsTable.key, set: { sortOrder: i + 1 } });
  }
  res.json({ success: true });
});

function formatOffer(offer: typeof offersTable.$inferSelect) {
  return {
    id: offer.id,
    title: offer.title,
    description: offer.description,
    category: offer.category,
    payout: parseFloat(String(offer.payout)),
    imageUrl: offer.imageUrl,
    offerUrl: offer.offerUrl,
    difficulty: offer.difficulty ?? "medium",
    estimatedTime: offer.estimatedTime,
    isActive: offer.isActive,
    createdAt: offer.createdAt,
  };
}

router.get("/admin/settings", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  res.json(getAllSettings());
});

router.put("/admin/settings", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const { key, value } = req.body as { key: string; value: string };
  if (!key || typeof value !== "string") {
    res.status(400).json({ error: "key and value required" });
    return;
  }
  try {
    await setCfg(key, value);
    logger.info({ key }, "Admin updated app setting");
    res.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update";
    logger.error({ err, key }, "Failed to update setting");
    res.status(400).json({ error: message });
  }
});

// ─── AI Intelligence Admin Endpoints ─────────────────────────────────────────

router.get("/admin/ai/batch-history", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const history = await db.select()
    .from(aiBatchAnalysisTable)
    .orderBy(desc(aiBatchAnalysisTable.runAt))
    .limit(20);

  res.json({ history });
});

router.post("/admin/ai/batch-run", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  res.json({ status: "started", message: "Batch analysis running in background" });

  runBatchAnalysis()
    .then(() => logger.info({ adminId: admin.id }, "Admin-triggered batch analysis complete"))
    .catch(err => logger.error({ err }, "Admin-triggered batch analysis failed"));
});

router.get("/admin/ai/user-scores", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const users = await db.select({
    userId: userProfilesTable.userId,
    riskScore: userProfilesTable.riskScore,
    trustScore: userProfilesTable.trustScore,
    fraudFlag: userProfilesTable.fraudFlag,
    status: userProfilesTable.status,
    lastAnalysisAt: userProfilesTable.lastAnalysisAt,
    totalEarned: userProfilesTable.totalEarned,
  })
    .from(userProfilesTable)
    .orderBy(desc(userProfilesTable.riskScore))
    .limit(100);

  const highRisk = users.filter(u => u.riskScore >= 70).length;
  const flagged = users.filter(u => u.fraudFlag).length;

  res.json({ total: users.length, highRisk, flagged, users });
});

// ─── Withdrawal Review Endpoint ───────────────────────────────────────────────
// Returns all DB data immediately (no AI call — fast). AI is fetched separately.
router.get("/admin/withdrawals/:withdrawalId/review", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  if (isNaN(withdrawalId)) { res.status(400).json({ error: "Invalid id" }); return; }

  // 1. Core withdrawal + user data (required to derive userId for subsequent queries)
  const [row] = await db
    .select({
      id: withdrawalsTable.id,
      userId: withdrawalsTable.userId,
      userEmail: usersTable.email,
      userFirstName: usersTable.firstName,
      userLastName: usersTable.lastName,
      userCreatedAt: usersTable.createdAt,
      amount: withdrawalsTable.amount,
      method: withdrawalsTable.method,
      address: withdrawalsTable.address,
      status: withdrawalsTable.status,
      adminNote: withdrawalsTable.adminNote,
      createdAt: withdrawalsTable.createdAt,
      riskScore: userProfilesTable.riskScore,
      trustScore: userProfilesTable.trustScore,
      fraudFlag: userProfilesTable.fraudFlag,
      lastIp: userProfilesTable.lastIp,
      deviceFingerprint: userProfilesTable.deviceFingerprint,
      userStatus: userProfilesTable.status,
      totalEarned: userProfilesTable.totalEarned,
      balance: userProfilesTable.balance,
      lastAnalysisAt: userProfilesTable.lastAnalysisAt,
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(withdrawalsTable.userId, usersTable.id))
    .leftJoin(userProfilesTable, eq(withdrawalsTable.userId, userProfilesTable.userId))
    .where(eq(withdrawalsTable.id, withdrawalId));

  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const userId = row.userId;
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // 2. Run all remaining queries in parallel
  const [
    completions,
    ipHistory,
    ipChanges24hRows,
    fraudHistory,
    statsToday,
    statsTotal,
    auditLogs,
  ] = await Promise.all([
    // Recent completions
    db.select({
      id: conversionsTable.id,
      clickId: conversionsTable.clickId,
      offerId: conversionsTable.offerId,
      offerTitle: offersTable.title,
      amount: conversionsTable.amount,
      status: conversionsTable.status,
      postbackData: conversionsTable.postbackData,
      completedAt: conversionsTable.createdAt,
    })
    .from(conversionsTable)
    .leftJoin(offersTable, eq(conversionsTable.offerId, offersTable.id))
    .where(and(eq(conversionsTable.userId, userId), sql`${conversionsTable.status} IN ('approved','completed')`))
    .orderBy(desc(conversionsTable.createdAt))
    .limit(30),

    // IP history
    db.selectDistinct({ ip: offerClicksTable.ipAddress, lastSeen: sql<string>`MAX(${offerClicksTable.createdAt})` })
    .from(offerClicksTable)
    .where(eq(offerClicksTable.userId, userId))
    .groupBy(offerClicksTable.ipAddress)
    .orderBy(sql`MAX(${offerClicksTable.createdAt}) DESC`)
    .limit(20),

    // Unique IPs in 24h
    db.select({ cnt: sql<string>`COUNT(DISTINCT ${offerClicksTable.ipAddress})` })
    .from(offerClicksTable)
    .where(and(eq(offerClicksTable.userId, userId), sql`${offerClicksTable.createdAt} >= ${since24h}`)),

    // Fraud events
    db.select()
    .from(fraudEventsTable)
    .where(eq(fraudEventsTable.userId, userId))
    .orderBy(desc(fraudEventsTable.createdAt))
    .limit(20),

    // Stats today
    db.select({
      cnt: count(),
      earned: sql<string>`COALESCE(SUM(${conversionsTable.amount}::numeric), 0)`,
    })
    .from(conversionsTable)
    .where(and(eq(conversionsTable.userId, userId), sql`${conversionsTable.createdAt} >= ${since24h}`, sql`${conversionsTable.status} IN ('approved','completed')`)),

    // Total withdrawals
    db.select({ cnt: count() })
    .from(withdrawalsTable)
    .where(eq(withdrawalsTable.userId, userId)),

    // Audit logs
    db.select({
      id: adminLogsTable.id,
      adminId: adminLogsTable.adminId,
      adminEmail: usersTable.email,
      action: adminLogsTable.action,
      details: adminLogsTable.details,
      createdAt: adminLogsTable.createdAt,
    })
    .from(adminLogsTable)
    .leftJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
    .where(and(
      eq(adminLogsTable.targetType, "withdrawal"),
      eq(adminLogsTable.targetId, String(withdrawalId)),
    ))
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(20),
  ]);

  const uniqueIps24h = Math.max(0, Number(ipChanges24hRows[0]?.cnt ?? 0) - 1);

  // 3. Grab click timestamps for completions (depends on step 2 completions result)
  const clickIds = completions.map(c => c.clickId).filter(Boolean);
  const clickTimestamps: Record<string, { ipAddress: string | null; userAgent: string | null; clickedAt: Date }> = {};
  if (clickIds.length > 0) {
    const clicks = await db
      .select({
        clickId: offerClicksTable.clickId,
        ipAddress: offerClicksTable.ipAddress,
        userAgent: offerClicksTable.userAgent,
        clickedAt: offerClicksTable.createdAt,
      })
      .from(offerClicksTable)
      .where(inArray(offerClicksTable.clickId, clickIds))
      .limit(clickIds.length);
    for (const c of clicks) {
      if (c.clickId) clickTimestamps[c.clickId] = { ipAddress: c.ipAddress, userAgent: c.userAgent, clickedAt: c.clickedAt };
    }
  }

  // 4. Build enriched completions list
  const enrichedCompletions = completions.map(c => {
    const click = c.clickId ? clickTimestamps[c.clickId] : null;
    const completionTimeSec = click
      ? Math.round((new Date(c.completedAt).getTime() - new Date(click.clickedAt).getTime()) / 1000)
      : null;
    const pb = c.postbackData as Record<string, unknown> | null;
    return {
      id: c.id,
      offerName: c.offerTitle ?? (pb?.offer_name as string | null) ?? "Unknown Offer",
      network: (pb?.source as string | null) ?? (pb?.network as string | null) ?? "Unknown",
      startTime: click?.clickedAt ?? null,
      completionTime: c.completedAt,
      completionTimeSec,
      amount: parseFloat(String(c.amount)),
      status: c.status,
      ip: click?.ipAddress ?? null,
      userAgent: click?.userAgent ?? null,
    };
  });

  res.json({
    withdrawal: {
      id: row.id,
      amount: parseFloat(String(row.amount)),
      method: row.method,
      address: row.address,
      status: row.status,
      adminNote: row.adminNote,
      createdAt: row.createdAt,
    },
    user: {
      id: userId,
      email: row.userEmail,
      firstName: row.userFirstName,
      lastName: row.userLastName,
      createdAt: row.userCreatedAt,
      status: row.userStatus,
      riskScore: row.riskScore ?? 0,
      trustScore: row.trustScore ?? 50,
      fraudFlag: row.fraudFlag ?? false,
      lastIp: row.lastIp,
      totalEarned: parseFloat(String(row.totalEarned ?? 0)),
      balance: parseFloat(String(row.balance ?? 0)),
      lastAnalysisAt: row.lastAnalysisAt,
      totalWithdrawals: (statsTotal as Array<{ cnt: number }>)[0]?.cnt ?? 0,
    },
    completions: enrichedCompletions,
    ipHistory: ipHistory.map(r => ({ ip: r.ip, lastSeen: r.lastSeen })),
    uniqueIps24h,
    fraudHistory: fraudHistory.map(f => ({
      id: f.id,
      type: f.type,
      severity: f.severity,
      details: f.details,
      resolved: f.resolved,
      ipAddress: f.ipAddress,
      createdAt: f.createdAt,
    })),
    aiAnalysis: null,
    auditLogs: (auditLogs as Array<{ id: number; adminId: string; adminEmail: string | null; action: string; details: unknown; createdAt: Date }>).map(l => ({
      id: l.id,
      adminEmail: l.adminEmail ?? l.adminId,
      action: l.action,
      details: l.details,
      createdAt: l.createdAt,
    })),
  });
});

// ─── Withdrawal AI Analysis (separate — run async after modal opens) ──────────
router.post("/admin/withdrawals/:withdrawalId/analyze", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  if (isNaN(withdrawalId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // Fetch only what we need for AI context
  const [[row], statsToday, ipChanges24hRows] = await Promise.all([
    db.select({
      userId: withdrawalsTable.userId,
      amount: withdrawalsTable.amount,
      userCreatedAt: usersTable.createdAt,
      riskScore: userProfilesTable.riskScore,
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(withdrawalsTable.userId, usersTable.id))
    .leftJoin(userProfilesTable, eq(withdrawalsTable.userId, userProfilesTable.userId))
    .where(eq(withdrawalsTable.id, withdrawalId))
    .limit(1),

    db.select({ cnt: count(), earned: sql<string>`COALESCE(SUM(${conversionsTable.amount}::numeric), 0)` })
    .from(conversionsTable)
    .where(and(
      sql`${conversionsTable.userId} = (SELECT user_id FROM withdrawals WHERE id = ${withdrawalId})`,
      sql`${conversionsTable.createdAt} >= ${since24h}`,
      sql`${conversionsTable.status} IN ('approved','completed')`,
    )),

    db.select({ cnt: sql<string>`COUNT(DISTINCT ip_address)` })
    .from(offerClicksTable)
    .where(and(
      sql`${offerClicksTable.userId} = (SELECT user_id FROM withdrawals WHERE id = ${withdrawalId})`,
      sql`${offerClicksTable.createdAt} >= ${since24h}`,
    )),
  ]);

  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const offersCompleted24h = Number(statsToday[0]?.cnt ?? 0);
  const earningsToday = parseFloat(String(statsToday[0]?.earned ?? 0));
  const uniqueIps24h = Math.max(0, Number(ipChanges24hRows[0]?.cnt ?? 0) - 1);

  try {
    const { realtimeFraudScore } = await import("../lib/intelligence.js");
    const aiAnalysis = await realtimeFraudScore({
      userId: row.userId,
      action: "withdrawal_requested",
      amount: parseFloat(String(row.amount)),
      ipChanges: uniqueIps24h,
      offersCompleted24h,
      earningsToday,
      currentRiskScore: row.riskScore ?? 0,
      accountAgeDays: row.userCreatedAt
        ? Math.floor((Date.now() - new Date(row.userCreatedAt).getTime()) / 86400000)
        : undefined,
    });
    res.json({ aiAnalysis });
  } catch (err) {
    logger.warn({ err }, "AI analysis failed for withdrawal review");
    res.status(500).json({ error: "AI analysis failed" });
  }
});

// ─── User action from withdrawal review (suspend / ban) ───────────────────────
router.post("/admin/withdrawals/:withdrawalId/user-action", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  const { action, note } = req.body as { action: "suspend" | "ban"; note?: string };

  if (!["suspend", "ban"].includes(action)) {
    res.status(400).json({ error: "Invalid action" }); return;
  }

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, withdrawalId));
  if (!withdrawal) { res.status(404).json({ error: "Not found" }); return; }

  const newStatus = action === "ban" ? "banned" : "suspended";
  await db.update(userProfilesTable)
    .set({ status: newStatus })
    .where(eq(userProfilesTable.userId, withdrawal.userId));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: `${action}_user_from_withdrawal_review`,
    targetId: String(withdrawalId),
    targetType: "withdrawal",
    details: { userId: withdrawal.userId, action, note },
  });

  res.json({ success: true, newStatus });
});

// ─── Push Notification Broadcast ──────────────────────────────────────────────

router.post("/admin/push/broadcast", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { title, body, url } = req.body as { title?: string; body?: string; url?: string };
  if (!title?.trim() || !body?.trim()) {
    res.status(400).json({ success: false, message: "Title and body are required" });
    return;
  }

  try {
    const result = await sendPushToAll({ title: title.trim(), body: body.trim(), url: url?.trim() });
    logger.info({ adminId: adminUser.id, sent: result.sent }, "Admin broadcast push sent");
    await db.insert(adminLogsTable).values({
      adminId: adminUser.id,
      action: "push_broadcast",
      targetType: "push",
      details: { title, body, url, sent: result.sent },
    });
    res.json({ success: true, sent: result.sent, removed: result.removed });
  } catch (err) {
    logger.error({ err }, "Failed to send broadcast push");
    res.status(500).json({ success: false, message: "Failed to send push notification" });
  }
});

router.post("/admin/push/send-to-user", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { userId, title, body, url } = req.body as { userId?: string; title?: string; body?: string; url?: string };
  if (!userId?.trim() || !title?.trim() || !body?.trim()) {
    res.status(400).json({ success: false, message: "userId, title, and body are required" });
    return;
  }

  try {
    await sendPushToUser(userId.trim(), { title: title.trim(), body: body.trim(), url: url?.trim() });
    logger.info({ adminId: adminUser.id, targetUserId: userId }, "Admin push sent to user");
    await db.insert(adminLogsTable).values({
      adminId: adminUser.id,
      action: "push_send_to_user",
      targetId: userId,
      targetType: "push",
      details: { title, body, url },
    });
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to send push to user");
    res.status(500).json({ success: false, message: "Failed to send push notification" });
  }
});

// ── Banned Wallets ────────────────────────────────────────────────────────────

router.get("/admin/banned-wallets", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const rows = await db.select().from(bannedWalletsTable).orderBy(desc(bannedWalletsTable.createdAt));
  res.json({ items: rows });
});

router.post("/admin/banned-wallets", async (req: Request, res: Response) => {
  const adminUser = req.user as AuthUser;
  if (!(await requireAdmin(req, res))) return;

  const address = (req.body.address ?? "").trim();
  const reason  = (req.body.reason ?? "").trim() || null;

  if (!address) {
    res.status(400).json({ error: "address is required" });
    return;
  }

  try {
    const [row] = await db.insert(bannedWalletsTable).values({
      address,
      reason,
      bannedBy: adminUser.email ?? adminUser.id,
    }).onConflictDoNothing().returning();

    if (!row) {
      res.status(409).json({ error: "This wallet address is already banned" });
      return;
    }

    await db.insert(adminLogsTable).values({
      adminId: adminUser.id,
      action: "ban_wallet",
      targetId: address,
      targetType: "wallet",
      details: { reason },
    });

    res.json({ success: true, item: row });
  } catch (err) {
    logger.error({ err }, "Failed to ban wallet");
    res.status(500).json({ error: "Failed to ban wallet" });
  }
});

router.delete("/admin/banned-wallets/:id", async (req: Request, res: Response) => {
  const adminUser = req.user as AuthUser;
  if (!(await requireAdmin(req, res))) return;

  const id = Number(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [deleted] = await db.delete(bannedWalletsTable).where(eq(bannedWalletsTable.id, id)).returning();
  if (!deleted) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "unban_wallet",
    targetId: deleted.address,
    targetType: "wallet",
    details: {},
  });

  res.json({ success: true });
});

// ── Coupon Management ─────────────────────────────────────────────────────────

function generateCouponCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const length = Math.random() < 0.5 ? 10 : 12;
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

router.post("/admin/coupons/generate", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const quantity = Math.min(500, Math.max(1, parseInt(String(req.body.quantity ?? "1"))));
  const amountUsd = parseFloat(String(req.body.amountUsd ?? "0"));

  if (isNaN(amountUsd) || amountUsd <= 0 || amountUsd > 1000) {
    res.status(400).json({ error: "Amount must be between $0.01 and $1000" });
    return;
  }

  const codes: string[] = [];
  const existingCodes = new Set(
    (await db.select({ code: couponsTable.code }).from(couponsTable)).map(r => r.code)
  );

  for (let i = 0; i < quantity; i++) {
    let code: string;
    let attempts = 0;
    do {
      code = generateCouponCode();
      attempts++;
    } while (existingCodes.has(code) && attempts < 100);
    existingCodes.add(code);
    codes.push(code);
  }

  const rows = codes.map(code => ({
    code,
    amountUsd: amountUsd.toFixed(4),
    createdBy: adminUser.id,
  }));

  const inserted = await db.insert(couponsTable).values(rows).returning();

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "generate_coupons",
    targetType: "coupon",
    details: { quantity, amountUsd },
  });

  res.json({ success: true, count: inserted.length, coupons: inserted.map(c => ({ code: c.code, amountUsd: c.amountUsd })) });
});

router.get("/admin/coupons", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const filter = String(req.query.filter ?? "all");

  const baseQuery = db
    .select({
      id: couponsTable.id,
      code: couponsTable.code,
      amountUsd: couponsTable.amountUsd,
      isRedeemed: couponsTable.isRedeemed,
      redeemedBy: couponsTable.redeemedBy,
      redeemedAt: couponsTable.redeemedAt,
      redeemedIp: couponsTable.redeemedIp,
      createdAt: couponsTable.createdAt,
      redeemedByEmail: usersTable.email,
    })
    .from(couponsTable)
    .leftJoin(usersTable, eq(usersTable.id, couponsTable.redeemedBy))
    .orderBy(desc(couponsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const filterCond =
    filter === "redeemed" ? eq(couponsTable.isRedeemed, true)
    : filter === "unused"   ? eq(couponsTable.isRedeemed, false)
    : undefined;

  const [items, [{ value: total }], redemptionCounts] = await Promise.all([
    filterCond ? baseQuery.where(filterCond) : baseQuery,
    db.select({ value: count() }).from(couponsTable),
    db
      .select({ userId: couponsTable.redeemedBy, total: count() })
      .from(couponsTable)
      .where(eq(couponsTable.isRedeemed, true))
      .groupBy(couponsTable.redeemedBy),
  ]);

  const userRedemptionCount: Record<string, number> = {};
  for (const r of redemptionCounts) {
    if (r.userId) userRedemptionCount[r.userId] = Number(r.total);
  }

  const enriched = items.map(item => ({
    ...item,
    userRedemptionCount: item.redeemedBy ? (userRedemptionCount[item.redeemedBy] ?? 1) : 0,
  }));

  res.json({ items: enriched, total, page, limit });
});

router.delete("/admin/coupons/:id", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [coupon] = await db.select().from(couponsTable).where(eq(couponsTable.id, id));
  if (!coupon) { res.status(404).json({ error: "Coupon not found" }); return; }
  if (coupon.isRedeemed) { res.status(409).json({ error: "Cannot delete a redeemed coupon" }); return; }

  await db.delete(couponsTable).where(eq(couponsTable.id, id));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "delete_coupon",
    targetType: "coupon",
    targetId: coupon.code,
    details: { amountUsd: coupon.amountUsd },
  });

  res.json({ success: true });
});

export default router;
