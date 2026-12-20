import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Activity data is required');
  const body = input as Record<string, unknown>;
  const { userId, teamId, type, minutes } = body;
  if (typeof userId !== 'string' || typeof teamId !== 'string' || typeof type !== 'string' || typeof minutes !== 'number') {
    throw httpError(400, 'userId, teamId, type, and minutes are required');
  }
  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(teamId)) {
    throw httpError(400, 'Invalid user or team ID');
  }
  if (!Number.isFinite(minutes) || minutes <= 0) throw httpError(400, 'Minutes must be a positive number');
  const [user, team] = await Promise.all([User.findById(userId), Team.findById(teamId)]);
  if (!user) throw httpError(404, 'User not found');
  if (!team) throw httpError(404, 'Team not found');
  const activity = await Activity.create({
    user: user._id,
    team: team._id,
    type,
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
  return activity.toObject();
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Team data is required');
  const body = input as Record<string, unknown>;
  if (typeof body.name !== 'string' || body.name.trim().length === 0) throw httpError(400, 'Team name is required');
  if (typeof body.mascot !== 'string' || body.mascot.trim().length === 0) throw httpError(400, 'Team mascot is required');
  const memberIds = Array.isArray(body.members)
    ? body.members.filter((member): member is string => typeof member === 'string' && mongoose.isValidObjectId(member))
    : [];
  const team = await Team.create({ name: body.name.trim(), mascot: body.mascot.trim(), members: memberIds });
  return team.toObject();
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    { $sort: { totalPoints: -1 } },
  ]);
  const teams = await Team.find({ _id: { $in: totals.map((entry) => entry._id) } }).lean();
  const names = new Map(teams.map((team) => [team._id.toString(), team.name]));
  return totals.map((entry, index) => ({
    teamName: names.get(entry._id.toString()) ?? 'Unknown team',
    totalPoints: entry.totalPoints,
    rank: index + 1,
  }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail }).lean();
  if (!user) throw httpError(404, 'User not found');
  const recent = await Activity.find({ user: user._id }).sort({ occurredAt: -1 }).limit(1).lean();
  const activityFocus = recent[0]?.type === 'run' ? 'endurance'
    : recent[0]?.type === 'strength' ? 'strength'
    : recent[0]?.type === 'cycle' ? 'cardio'
    : null;
  const focus = activityFocus ?? user.fitnessGoal;
  let workout = await Workout.findOne({ focus }).lean();
  if (!workout) workout = await Workout.findOne({ focus: user.fitnessGoal }).lean();
  if (!workout) throw httpError(404, 'No matching workout found');
  return [{
    ...workout,
    reason: recent[0]
      ? `Recommended for your recent ${recent[0].type} activity and ${focus} goal`
      : `Recommended for your ${focus} fitness goal`,
  }];
}

export { User };
