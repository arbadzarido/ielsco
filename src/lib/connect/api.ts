// Browser-side calls to the IELSco Connect RPCs. Every rule (who may see, contact, register, match) is enforced in the
// database functions; these wrappers only shape arguments and turn error codes into sentences people can act on.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingRelation } from "@/lib/dashboard/profile";
import type {
  CallInfo, CallMode, CallStyle, Circle, CircleChannel, CircleChatMessage, CirclePost, CommunityIdentity, CommunityNotification, CommunityPrefs, IdentityPrefs, LinkDiscussions, CommunitySummary, FeedPost, Reaction, ConnectionRow, ConnectSummary, DiscoverFilters, DiscoverRow, IntroRequest, MeetingDetails,
  Message, Passport, Person, QuickMatchState, Room, RoomInput, MemberPreview } from "./types";

// Thrown while the Connect migrations are not applied yet; pages show a "not switched on yet" notice.
export class ConnectUnavailableError extends Error {
  constructor() {
    super("IELSco Connect isn't switched on yet: its database update is pending. Nothing was saved.");
    this.name = "ConnectUnavailableError";
  }
}

const MESSAGES: Record<string, string> = {
  passport_required: "Finish your Passport first: add a display name, accept the Connect guidelines and confirm you are 18 or older.",
  display_name_required: "Add a display name of at least 2 characters.",
  guidelines_and_age_required: "To appear in Discover, accept the Connect guidelines and confirm you are 18 or older.",
  invalid_timezone: "Choose a time zone from the list.",
  not_available: "This member isn't available to contact.",
  already_connected: "You're already connected. Send a message instead.",
  already_pending: "You've already sent an intro to this member. Wait for their answer.",
  they_asked_you: "This member already sent you an intro. Open your requests to answer it.",
  cooldown: "This member declined your last intro. You can try again 30 days after their answer.",
  rate_limited: "You've reached the limit for now. Please try again later.",
  request_not_pending: "This request was already answered or cancelled.",
  not_connected: "You can only message mutual connections. Send an intro first.",
  empty_message: "Write a message first.",
  room_not_found: "This room doesn't exist or isn't available to you.",
  room_cancelled: "This room was cancelled.",
  room_completed: "This room has already ended.",
  room_not_open: "This room isn't open for registration.",
  registration_closed: "Registration for this room has closed.",
  full: "This room is full.",
  host_cannot_register: "You're hosting this room, so you don't need to register.",
  not_registered: "You're not registered for this room (or it has already ended).",
  start_in_past: "Choose a start time at least 15 minutes from now.",
  start_too_far: "Rooms can be scheduled up to 180 days ahead.",
  deadline_after_start: "The registration deadline must be before the start time.",
  invalid_duration: "Duration must be between 15 and 240 minutes.",
  invalid_capacity: "Capacity must be between 2 and 500 people.",
  capacity_below_registrations: "Capacity can't be lower than the number of people already registered.",
  invalid_meeting_url: "The meeting link must start with https://.",
  invalid_discord_url: "For Discord rooms, use a discord.gg or discord.com link.",
  invalid_delivery: "Choose where the room takes place.",
  title_required: "Add a title (at least 3 characters).",
  quick_match_disabled: "Quick Match isn't switched on yet.",
  call_not_found: "This call isn't available.",
  call_not_active: "This call has ended.",
  call_not_ended: "The call is still running.",
  not_a_member: "Join this Circle to read and post in its discussion.",
  circle_not_found: "This Circle isn't available.",
  post_not_found: "This post was removed or can't be replied to.",
  message_not_found: "This message was already removed.",
  channel_not_found: "This channel isn't available.",
  too_many_mentions: "You can mention up to 5 people at a time.",
  bad_link: "Only links to IELSco pages (opportunities, programmes, events) can be attached.",
  bad_emoji: "That reaction isn't available.",
  note_required: "Add a short note saying why (it's kept in the role history).",
  already_has_role: "This member already has that role.",
  founder_only: "Only the Founder can do this.",
  use_ielsco_names: "Use IELSco names here, not Elco plan names.",
  bad_category: "That opportunity type isn't available.",
};

function friendly(message: string) {
  const code = Object.keys(MESSAGES).find((k) => new RegExp(`\\b${k}\\b`).test(message));
  return code ? MESSAGES[code] : `Something went wrong: ${message}`;
}

async function call<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (isMissingRelation(error)) throw new ConnectUnavailableError();
    throw new Error(friendly(error.message));
  }
  return data as T;
}

const orNull = (v: string) => (v.trim() ? v.trim() : null);

export const connectApi = {
  summary: (s: SupabaseClient) => call<ConnectSummary>(s, "connect_summary"),
  myPassport: (s: SupabaseClient) => call<Passport>(s, "my_passport"),
  savePassport: (s: SupabaseClient, p: Partial<Passport> & { accept_guidelines?: boolean; confirm_adult?: boolean }) =>
    call<Passport>(s, "save_passport", { p }),

  discover: (s: SupabaseClient, f: DiscoverFilters, offset: number, limit: number) =>
    call<DiscoverRow[]>(s, "list_connect_people", {
      p_search: orNull(f.search), p_country: orNull(f.country), p_speaks: orNull(f.speaks), p_learning: orNull(f.learning),
      p_english_level: orNull(f.englishLevel), p_topic: orNull(f.topic), p_goal: orNull(f.goal), p_activity: orNull(f.activity),
      p_day: orNull(f.day), p_limit: limit, p_offset: offset,
    }),
  person: (s: SupabaseClient, id: string) => call<Person | null>(s, "connect_person", { p_user: id }),
  preview: (s: SupabaseClient, id: string) => call<MemberPreview | null>(s, "member_preview", { p_user: id }),

  sendIntro: (s: SupabaseClient, to: string, intro: { message: string; reason: string; common: string; topic: string }) =>
    call<string>(s, "send_connect_request", { p_recipient: to, p_message: intro.message, p_reason: intro.reason, p_common: intro.common, p_topic: intro.topic }),
  requests: (s: SupabaseClient, box: "incoming" | "outgoing") => call<IntroRequest[]>(s, "list_connect_requests", { p_box: box }),
  respond: (s: SupabaseClient, id: string, accept: boolean) => call<string>(s, "respond_connect_request", { p_id: id, p_accept: accept }),
  cancelIntro: (s: SupabaseClient, id: string) => call<string>(s, "cancel_connect_request", { p_id: id }),

  connections: (s: SupabaseClient) => call<ConnectionRow[]>(s, "list_connect_connections"),
  messages: (s: SupabaseClient, withId: string, before: number | null, limit = 30) =>
    call<Message[]>(s, "list_connect_messages", { p_with: withId, p_before: before, p_limit: limit }),
  send: (s: SupabaseClient, to: string, body: string) => call<{ id: number; created_at: string }[]>(s, "send_connect_message", { p_to: to, p_body: body }),
  markRead: (s: SupabaseClient, withId: string) => call<null>(s, "mark_connect_read", { p_with: withId }),

  block: (s: SupabaseClient, id: string) => call<string>(s, "block_member", { p_user: id }),
  unblock: (s: SupabaseClient, id: string) => call<string>(s, "unblock_member", { p_user: id }),
  blocks: (s: SupabaseClient) => call<{ id: string; display_name: string; blocked_at: string }[]>(s, "list_my_blocks"),
  report: (s: SupabaseClient, r: { user: string; context: string; contextId?: string | null; reason: string; details: string; block: boolean }) =>
    call<string>(s, "report_member", { p_user: r.user, p_context: r.context, p_context_id: r.contextId ?? null, p_reason: r.reason, p_details: r.details, p_block: r.block }),

  rooms: (s: SupabaseClient, scope: "discover" | "joined" | "hosting", o: { category?: string; language?: string; past?: boolean; offset?: number; limit?: number } = {}) =>
    call<Room[]>(s, "list_connect_rooms", {
      p_scope: scope, p_category: o.category || null, p_language: o.language || null, p_include_past: !!o.past,
      p_limit: o.limit ?? 20, p_offset: o.offset ?? 0,
    }),
  room: (s: SupabaseClient, id: string) => call<Room>(s, "get_connect_room", { p_id: id }),
  saveRoom: (s: SupabaseClient, id: string | null, p: RoomInput) => call<string>(s, "save_connect_room", { p_id: id, p }),
  setRoomStatus: (s: SupabaseClient, id: string, status: "published" | "draft" | "cancelled") =>
    call<string>(s, "set_connect_room_status", { p_id: id, p_status: status }),
  register: (s: SupabaseClient, id: string) => call<string>(s, "register_connect_room", { p_id: id }),
  unregister: (s: SupabaseClient, id: string) => call<string>(s, "cancel_connect_room_registration", { p_id: id }),
  meeting: (s: SupabaseClient, id: string) => call<MeetingDetails | null>(s, "connect_room_meeting", { p_id: id }),
  participants: (s: SupabaseClient, id: string) =>
    call<{ id: string; display_name: string; avatar_url: string | null; registered_at: string }[]>(s, "connect_room_participants", { p_id: id }),

  qmPoll: (s: SupabaseClient) => call<QuickMatchState>(s, "quick_match_poll"),
  qmJoin: (s: SupabaseClient, mode: CallMode, style: CallStyle) => call<{ status: "matched" | "waiting"; call_id?: string }>(s, "quick_match_join", { p_mode: mode, p_style: style }),
  qmLeave: (s: SupabaseClient) => call<null>(s, "quick_match_leave"),
  qmCall: (s: SupabaseClient, id: string) => call<CallInfo>(s, "quick_match_call", { p_call: id }),
  qmSignal: (s: SupabaseClient, id: string, kind: "offer" | "answer" | "ice" | "bye", payload: unknown) =>
    call<number>(s, "quick_match_signal", { p_call: id, p_kind: kind, p_payload: payload }),
  qmSignals: (s: SupabaseClient, id: string, after: number) =>
    call<{ id: number; kind: "offer" | "answer" | "ice" | "bye"; payload: unknown }[]>(s, "quick_match_signals", { p_call: id, p_after: after }),
  qmEnd: (s: SupabaseClient, id: string, reason: "left" | "skipped" | "failed" | "reported" | "blocked") => call<null>(s, "quick_match_end", { p_call: id, p_reason: reason }),
  qmFeedback: (s: SupabaseClient, id: string, connect: boolean, enjoyed: boolean) =>
    call<"connected" | "saved">(s, "quick_match_feedback", { p_call: id, p_connect: connect, p_enjoyed: enjoyed }),
};

export const circlesApi = {
  list: (s: SupabaseClient) => call<Circle[]>(s, "list_circles"),
  join: (s: SupabaseClient, id: string) => call<string>(s, "join_circle", { p_circle: id }),
  leave: (s: SupabaseClient, id: string) => call<string>(s, "leave_circle", { p_circle: id }),
  posts: (s: SupabaseClient, id: string, before: string | null = null) => call<CirclePost[]>(s, "list_circle_posts", { p_circle: id, p_before: before, p_limit: 20 }),
  // p_prompt is honoured for staff only (checked in post_circle()).
  post: (s: SupabaseClient, id: string, body: string, parent: string | null = null, prompt = false) => call<string>(s, "post_circle", { p_circle: id, p_body: body, p_parent: parent, p_prompt: prompt }),
  remove: (s: SupabaseClient, postId: string) => call<string>(s, "remove_circle_post", { p_id: postId }),
  // Circle chat: members and staff only (checked in the functions). Poll with `after` for newer messages.
  chat: (s: SupabaseClient, id: string, after: string | null = null, channel: string | null = null) =>
    call<CircleChatMessage[]>(s, "list_circle_chat", { p_circle: id, p_after: after, p_channel: channel }),
  sendChat: (s: SupabaseClient, id: string, body: string, channel: string | null = null, mentions: string[] = []) =>
    call<string>(s, "send_circle_chat", { p_circle: id, p_body: body, p_channel: channel, p_mentions: mentions.length ? mentions : null }),
  removeChat: (s: SupabaseClient, messageId: string) => call<string>(s, "remove_circle_chat", { p_id: messageId }),
};

// Community layer (feed, channels, reactions, mentions, notifications). Every rule is in the database functions.
export type FeedQuery = { circle?: string | null; channel?: string | null; before?: string | null; sort?: "new" | "active"; announcements?: boolean; limit?: number };
export const communityApi = {
  feed: (s: SupabaseClient, q: FeedQuery = {}) => call<FeedPost[]>(s, "community_feed", {
    p_circle: q.circle ?? null, p_channel: q.channel ?? null, p_before: q.before ?? null, p_limit: q.limit ?? 20, p_sort: q.sort ?? "new", p_announcements: q.announcements ?? false }),
  thread: async (s: SupabaseClient, post: string) => (await call<FeedPost[]>(s, "community_thread", { p_post: post }))[0] ?? null,
  channels: (s: SupabaseClient, circle: string) => call<CircleChannel[]>(s, "list_circle_channels", { p_circle: circle }),
  markRead: (s: SupabaseClient, channel: string) => call<null>(s, "mark_channel_read", { p_channel: channel }),
  post: (s: SupabaseClient, p: { circle: string; body: string; parent?: string | null; channel?: string | null; mentions?: string[]; link?: string | null; pin?: boolean }) =>
    call<string>(s, "post_circle", { p_circle: p.circle, p_body: p.body, p_parent: p.parent ?? null, p_prompt: p.pin ?? false, p_channel: p.channel ?? null,
      p_mentions: p.mentions?.length ? p.mentions : null, p_link: p.link || null }),
  remove: (s: SupabaseClient, postId: string) => call<string>(s, "remove_circle_post", { p_id: postId }),
  follow: (s: SupabaseClient, post: string, on: boolean) => call<boolean>(s, "follow_post", { p_post: post, p_follow: on }),
  react: (s: SupabaseClient, kind: "post" | "chat", target: string, emoji: string) => call<Reaction[]>(s, "toggle_reaction", { p_kind: kind, p_target: target, p_emoji: emoji }),
  mentionSearch: (s: SupabaseClient, circle: string, q: string) => call<{ id: string; display_name: string; avatar_url: string | null }[]>(s, "community_mention_search", { p_circle: circle, p_q: q }),
  notifications: (s: SupabaseClient, limit = 30) => call<CommunityNotification[]>(s, "community_notifications_list", { p_limit: limit }),
  readNotifications: (s: SupabaseClient, id: string | null = null) => call<number>(s, "community_notifications_read", { p_id: id }),
  summary: (s: SupabaseClient) => call<CommunitySummary | null>(s, "community_summary"),
  prefs: (s: SupabaseClient) => call<CommunityPrefs>(s, "community_get_prefs"),
  identity: (s: SupabaseClient, user: string | null = null) => call<CommunityIdentity | null>(s, "community_identity", { p_user: user }),
  setIdentityPrefs: (s: SupabaseClient, p: Omit<IdentityPrefs, "sound"> & { sound?: "on" | "off" | null }) =>
    call<CommunityIdentity>(s, "community_set_identity_prefs", { p_show_roles: p.show_roles, p_show_tier: p.show_tier, p_show_badges: p.show_badges, p_featured: p.featured_badges, p_sound: p.sound ?? null }),
  linkDiscussions: (s: SupabaseClient, path: string, limit = 3) => call<LinkDiscussions | null>(s, "community_link_discussions", { p_path: path, p_limit: limit }),
  setOpportunityAlerts: (s: SupabaseClient, categories: string[]) => call<CommunityPrefs>(s, "community_set_opportunity_alerts", { p_categories: categories }),
  setPrefs: (s: SupabaseClient, p: CommunityPrefs) => call<CommunityPrefs>(s, "community_set_prefs", { p_mentions: p.notify_mentions, p_replies: p.notify_replies, p_following: p.notify_following }),
};

export const isUnavailable = (e: unknown) => e instanceof ConnectUnavailableError;
