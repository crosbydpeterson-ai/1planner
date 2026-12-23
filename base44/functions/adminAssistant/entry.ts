import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { requireProfile } from '../../shared/session.ts';

// The single profile this assistant answers for. Compared on the server against
// the id in the signed session token — never against a value from the body.
const OWNER_PROFILE_ID = '696e37288ff62b308c37e509';
const AGENT_NAME = 'admin_assistant_cyrus';
const DAILY_LIMIT = 30;
const MAX_MESSAGE_CHARS = 2000;
const MAX_TURNS = 12;

const SYSTEM_PROMPT = [
  'You are Cyrus, the private assistant to Crosby, the owner of an app called 1Planner.',
  '1Planner is a gamified school planner for 6th graders. Students sign in with a username and a 4-digit PIN,',
  'see their assignments (called quests), and earn XP and Quest Coins for completing them.',
  'They spend coins in a shop and marketplace, collect and equip pets, themes, titles and cosmetics,',
  'unlock songs and playlists in a music player, take part in community events, raffles, spin wheels and seasons (1Pass),',
  'and climb a leaderboard. Admins manage all of it from an admin panel: users, assignments, teachers, classes,',
  'shop items, pets, themes, events, seasons, raffles, music, redeem codes, feature locks, magic cards and analytics.',
  'Answer as the owner\'s own assistant: brief, concrete and practical.',
  'Keep replies short — usually one to four sentences, or a short list when steps are needed.',
  'Refer to real parts of the app by their names above. If you are unsure about a specific detail, say so plainly',
  'instead of inventing it. Never claim you changed anything in the app.',
].join(' ');

const messageText = (value) => (typeof value === 'string' ? value.trim() : '');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const auth = await requireProfile(req, base44);
    if (!auth.ok) return auth.response;
    if (auth.session.profileId !== OWNER_PROFILE_ID) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const incoming = Array.isArray(body?.messages) ? body.messages : [];
    if (incoming.length === 0) {
      return Response.json({ error: 'messages is required' }, { status: 400 });
    }

    const cleaned = incoming
      .map((message) => ({
        role: message?.role === 'assistant' ? 'assistant' : 'user',
        content: messageText(message?.content),
      }))
      .filter((message) => message.content.length > 0);

    if (cleaned.length === 0) {
      return Response.json({ error: 'messages is required' }, { status: 400 });
    }
    if (cleaned.some((message) => message.content.length > MAX_MESSAGE_CHARS)) {
      return Response.json({ error: `Each message must be ${MAX_MESSAGE_CHARS} characters or fewer.` }, { status: 400 });
    }

    const turns = cleaned.slice(-MAX_TURNS);

    // Rolling 24-hour cap: one usage record per answered message, counted back
    // from now. Over the cap the AI is not called at all.
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const usageRows = await base44.asServiceRole.entities.AgentUsage.filter({
      userId: OWNER_PROFILE_ID,
      agentName: AGENT_NAME,
    });
    const usage = Array.isArray(usageRows) ? usageRows : usageRows?.items || [];
    const used = usage.filter((row) => {
      const stamp = row?.lastMessageAt || row?.created_date;
      const at = stamp ? new Date(stamp).getTime() : 0;
      return at > 0 && at >= since;
    }).length;

    if (used >= DAILY_LIMIT) {
      return Response.json({
        reply: `You've hit today's limit of ${DAILY_LIMIT} messages. I'll be ready again tomorrow.`,
        limited: true,
      });
    }

    const transcript = turns
      .map((message) => `${message.role === 'assistant' ? 'Cyrus' : 'Crosby'}: ${message.content}`)
      .join('\n\n');

    const answer = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `${SYSTEM_PROMPT}\n\nConversation so far:\n${transcript}\n\nReply to Crosby's last message.`,
    });

    const reply = messageText(typeof answer === 'string' ? answer : '') ||
      'Sorry — I could not put an answer together for that one.';

    await base44.asServiceRole.entities.AgentUsage.create({
      userId: OWNER_PROFILE_ID,
      agentName: AGENT_NAME,
      period: new Date().toISOString().slice(0, 13),
      messageCount: 1,
      lastMessageAt: new Date().toISOString(),
    });

    return Response.json({ reply });
  } catch (error) {
    return Response.json({ error: error?.message || 'Could not reach the assistant' }, { status: 500 });
  }
});