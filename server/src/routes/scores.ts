import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireUser } from '../middleware/auth.js';
import { parse } from '../validate.js';

const MODES = ['survival', 'time_attack', 'boss_battle'] as const;
type Mode = (typeof MODES)[number];

const count = (max: number) => z.number().int().min(0).max(max);

/**
 * Scores are computed by the client, so they can't be fully trusted. These checks only
 * reject impossible values; see README "Leaderboard integrity".
 */
const scoreSchema = z
  .object({
    mode: z.enum(MODES),
    score: count(10_000_000),
    kills: count(100_000),
    waves: count(10_000),
    accuracy: z.number().min(0).max(1),
    headshots: count(100_000),
    bestCombo: count(100_000),
    timeSurvived: z.number().min(0).max(6 * 60 * 60),
    victory: z.boolean(),
  })
  .refine((s) => s.headshots <= s.kills && s.bestCombo <= s.kills, { message: 'Inconsistent stats' })
  .refine((s) => s.mode !== 'time_attack' || s.timeSurvived <= 90, { message: 'Time Attack runs last 60 seconds' });

const PERIODS = { all: null, week: '7 days', day: '1 day' } as const;
const leaderboardQuery = z.object({
  mode: z.enum(MODES).default('survival'),
  period: z.enum(['all', 'week', 'day']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

/**
 * Each player's single best run per mode, ranked; on equal scores whoever got there first ranks higher.
 * $1 = mode, $2 = period interval or NULL for all-time.
 */
const RANKED_BESTS = `
  WITH best AS (
    SELECT DISTINCT ON (s.user_id)
           s.user_id, s.score, s.kills, s.waves, s.accuracy, s.victory, s.created_at
      FROM scores s
     WHERE s.mode = $1
       AND ($2::interval IS NULL OR s.created_at > now() - $2::interval)
     ORDER BY s.user_id, s.score DESC, s.created_at ASC
  )
  SELECT RANK() OVER (ORDER BY b.score DESC, b.created_at ASC) AS rank,
         b.user_id, u.username, b.score, b.kills, b.waves, b.accuracy, b.victory, b.created_at
    FROM best b JOIN users u ON u.id = b.user_id`;

interface RankedRow {
  rank: number;
  user_id: number;
  username: string;
  score: number;
  kills: number;
  waves: number;
  accuracy: number;
  victory: boolean;
  created_at: Date;
}

const toEntry = (r: RankedRow, meId: number | undefined) => ({
  rank: r.rank,
  username: r.username,
  score: r.score,
  kills: r.kills,
  waves: r.waves,
  accuracy: r.accuracy,
  victory: r.victory,
  createdAt: r.created_at.toISOString(),
  isMe: r.user_id === meId,
});

async function rankOf(userId: number, mode: Mode): Promise<number | null> {
  const { rows } = await pool.query<{ rank: number }>(
    `SELECT rank FROM (${RANKED_BESTS}) ranked WHERE user_id = $3`,
    [mode, null, userId],
  );
  return rows[0]?.rank ?? null;
}

const submitLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 40,
  keyGenerator: (req) => `user:${req.user!.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many scores submitted. Take a breather.' },
});

export const scoresRouter = Router();

scoresRouter.post('/scores', requireUser, submitLimiter, async (req, res) => {
  const s = parse(scoreSchema, req.body, res);
  if (!s) return;
  const userId = req.user!.id;

  const { rows: prev } = await pool.query<{ best: number | null }>(
    'SELECT max(score) AS best FROM scores WHERE user_id = $1 AND mode = $2',
    [userId, s.mode],
  );
  const previousBest = prev[0]?.best ?? null;

  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO scores (user_id, mode, score, kills, waves, accuracy, headshots, best_combo, time_survived, victory)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [userId, s.mode, s.score, s.kills, s.waves, s.accuracy, s.headshots, s.bestCombo, s.timeSurvived, s.victory],
  );

  res.status(201).json({
    id: rows[0]!.id,
    personalBest: previousBest === null || s.score > previousBest,
    previousBest,
    rank: await rankOf(userId, s.mode),
  });
});

scoresRouter.get('/leaderboard', async (req, res) => {
  const q = parse(leaderboardQuery, req.query, res);
  if (!q) return;
  const interval = PERIODS[q.period];
  const meId = req.user?.id;

  const [top, me, total] = await Promise.all([
    pool.query<RankedRow>(`${RANKED_BESTS} ORDER BY b.score DESC, b.created_at ASC LIMIT $3`, [q.mode, interval, q.limit]),
    meId === undefined
      ? Promise.resolve(null)
      : pool.query<RankedRow>(`SELECT * FROM (${RANKED_BESTS}) ranked WHERE user_id = $3`, [q.mode, interval, meId]),
    pool.query<{ n: number }>(
      `SELECT count(DISTINCT user_id) AS n FROM scores
        WHERE mode = $1 AND ($2::interval IS NULL OR created_at > now() - $2::interval)`,
      [q.mode, interval],
    ),
  ]);

  const meRow = me?.rows[0];
  res.json({
    mode: q.mode,
    period: q.period,
    totalPlayers: total.rows[0]?.n ?? 0,
    entries: top.rows.map((r) => toEntry(r, meId)),
    me: meRow ? toEntry(meRow, meId) : null,
  });
});
