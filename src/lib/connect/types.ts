// IELSco Connect shapes, as returned by the RPCs in supabase/migrations/20261028*_connect_*.sql.

export interface Passport {
  exists: boolean;
  display_name: string;
  avatar_url: string | null;
  origin_country: string | null;
  country: string | null;
  city: string | null;
  timezone: string | null;
  bio: string | null;
  english_level: string | null;
  languages_spoken: string[];
  languages_learning: string[];
  learning_goal: string | null;
  topics: string[];
  activities: string[];
  goals: string[];
  availability_days: string[];
  availability_times: string[];
  status: "open" | "busy" | null;
  discoverable: boolean;
  guidelines_accepted: boolean;
  adult_confirmed: boolean;
  public_fields: string[];
}

export type Relation = "connected" | "request_sent" | "request_received" | null;

// Privacy-masked member card (connect_card). city/timezone are only filled for mutual connections.
export interface Person {
  id: string;
  display_name: string;
  avatar_url: string | null;
  origin_country: string | null;
  country: string | null;
  role_status: string | null;
  bio: string | null;
  english_level: string | null;
  languages_spoken: string[];
  languages_learning: string[];
  learning_goal: string | null;
  topics: string[];
  activities: string[];
  goals: string[];
  availability_days: string[];
  availability_times: string[];
  status: "open" | "busy" | null;
  city: string | null;
  timezone: string | null;
  relation?: Relation;
}

export interface DiscoverRow {
  person: Person;
  score: number;
  they_teach: string[];
  they_learn: string[];
  shared_topics: string[];
  shared_goals: string[];
  shared_days: string[];
  relation: Relation;
}

export interface DiscoverFilters {
  search: string;
  country: string;
  speaks: string;
  learning: string;
  englishLevel: string;
  topic: string;
  goal: string;
  activity: string;
  day: string;
}

export interface IntroRequest {
  id: string;
  box: "incoming" | "outgoing";
  status: "pending" | "accepted" | "declined" | "cancelled";
  message: string | null;
  reason: string | null;
  common: string | null;
  topic: string | null;
  created_at: string;
  responded_at: string | null;
  person: Person | null;
}

export interface ConnectionRow {
  person: Person;
  source: "intro" | "quick_match";
  connected_at: string;
  last_body: string | null;
  last_at: string | null;
  last_mine: boolean | null;
  unread: number;
  blocked: boolean;
}

export interface Message {
  id: number;
  mine: boolean;
  body: string;
  created_at: string;
}

export interface ConnectSummary {
  ready: boolean;
  discoverable: boolean;
  incoming: number;
  outgoing: number;
  connections: number;
  unread: number;
  rooms_joined: number;
  rooms_hosting: number;
}

export type RoomState = "draft" | "cancelled" | "completed" | "live" | "full" | "closed" | "open";

export interface Room {
  id: string;
  title: string;
  description: string | null;
  topic: string | null;
  category: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  duration_min: number;
  capacity: number;
  registered_count: number;
  language: string;
  registration_deadline: string | null;
  visibility: "members" | "unlisted";
  status: "draft" | "published" | "cancelled";
  delivery: "discord" | "external_link" | "ielsco_hosted";
  host: { id: string; display_name: string; avatar_url: string | null };
  is_host: boolean;
  is_registered: boolean;
  state: RoomState;
}

export interface RoomInput {
  title: string;
  description: string;
  topic: string;
  category: string;
  starts_at: string;
  timezone: string;
  duration_min: number;
  capacity: number;
  language: string;
  registration_deadline: string | null;
  visibility: "members" | "unlisted";
  delivery: "discord" | "external_link";
  meeting_url: string;
  meeting_notes: string;
  publish?: boolean;
}

export interface MeetingDetails {
  delivery: Room["delivery"];
  meeting_url: string | null;
  meeting_notes: string | null;
}

export type CallMode = "voice" | "video";
export type CallStyle = "ai_topic" | "free_talk";

export interface QuickMatchState {
  enabled: boolean;
  ready: boolean;
  waiting: { mode: CallMode; style: CallStyle; since: string } | null;
  call_id: string | null;
}

export interface CallInfo {
  id: string;
  mode: CallMode;
  style: CallStyle;
  role: "caller" | "callee";
  prompt: string | null;
  other: { id: string; display_name: string; avatar_url: string | null };
  created_at: string;
  expires_at: string;
  server_now: string;
  ended: boolean;
  end_reason: string | null;
  ended_by_me: boolean;
  my_connect: boolean | null;
  my_enjoyed: boolean | null;
  connected: boolean;
}

export type CircleColor = "teal" | "coral" | "violet" | "amber" | "navy" | "green";

export interface Circle {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  color: CircleColor;
  room_categories: string[];
  members: number;
  posts_7d: number;
  last_post_at: string | null;
  is_member: boolean;
  visibility?: "open" | "members";
  /** Set for programme Circles (GIF, Step Up, Elcourse): membership comes from the programme's records. */
  programme?: "gif" | "stepup" | "elcourse" | null;
  unread?: number;
}

export interface CircleAuthor { id: string; display_name: string; avatar_url: string | null; roles?: string[]; tier?: string | null }

export interface IdentityRole { code: string; title: string; authority: boolean; scope: string | null }
export interface IdentityBadge { code: string; title: string; description: string; icon: string; earned_at: string; featured: boolean }
export interface IdentityPrefs { show_roles: boolean; show_tier: boolean; show_badges: boolean; featured_badges: string[]; sound: "on" | "off" | null }
/** community_identity(): what a viewer may see. Self also gets prefs, benefits and whether tiers are switched on. */
export interface CommunityIdentity {
  me: boolean;
  roles: IdentityRole[];
  tier: string | null;
  badges: IdentityBadge[];
  tier_feature_on?: boolean;
  benefits?: { speaking_club_per_month: number | null; mentoring_per_month: number | null; ends_at: string } | null;
  prefs?: IdentityPrefs;
}

/** member_preview(): the card behind a name or avatar. `card` (the Passport) only when the member is discoverable or
 * connected to the viewer; everyone with an Elco-Pass has the basic part. Null for blocked pairs. */
export interface MemberPreview {
  id: string;
  me: boolean;
  display_name: string;
  avatar_url: string | null;
  member_since: string | null;
  identity: CommunityIdentity | null;
  posts: number;
  full: boolean;
  relation: Relation;
  card: Person | null;
}

export interface Reaction { emoji: string; count: number; mine: boolean }
export const REACTION_EMOJI = ["👍", "❤️", "😂", "🎉", "🙌", "💡"] as const;

export interface CircleReply { id: string; body: string; created_at: string; mine: boolean; author: CircleAuthor; reactions?: Reaction[] }

export interface CircleChatMessage {
  id: string;
  author: CircleAuthor;
  body: string;
  created_at: string;
  mine: boolean;
  channel_id?: string;
  reactions?: Reaction[];
}

export interface CircleChannel { id: string; slug: string; name: string; topic: string | null; sort: number; unread: number }

/** One discussion in the community feed (community_feed / community_thread). */
export interface FeedPost {
  id: string;
  circle: { id: string; name: string; color: CircleColor };
  channel: { id: string; slug: string; name: string } | null;
  author: CircleAuthor;
  body: string;
  link_path: string | null;
  is_prompt: boolean;
  created_at: string;
  last_activity_at?: string;
  reply_count?: number;
  mine: boolean;
  following: boolean;
  reactions: Reaction[];
  latest_replies?: CircleReply[];
  replies?: CircleReply[];
}

export interface CommunityNotification {
  id: string;
  reason: "mention" | "reply" | "thread" | "opportunity";
  count: number;
  created_at: string;
  read_at: string | null;
  actor: CircleAuthor | null;
  circle: { id: string; name: string };
  channel: { id: string; name: string } | null;
  post_id: string | null;
  chat_id: string | null;
  snippet: string | null;
  opportunity?: { slug: string; title: string; organizer: string; deadline: string | null } | null;
}
export interface CommunitySummary { ready: boolean; notifications: number; unread: number; sound?: "on" | "off" | null }
export interface CommunityPrefs { notify_mentions: boolean; notify_replies: boolean; notify_following: boolean; opportunity_alerts?: string[] }

/** community_link_discussions(): discussions that link one IELSco page. */
export interface LinkDiscussions {
  count: number;
  posts: { id: string; snippet: string; created_at: string; replies: number; author: CircleAuthor; circle: string; channel: string | null }[];
}

export interface CirclePost {
  id: string;
  author: CircleAuthor;
  body: string;
  is_prompt: boolean;
  created_at: string;
  mine: boolean;
  replies: CircleReply[];
}
