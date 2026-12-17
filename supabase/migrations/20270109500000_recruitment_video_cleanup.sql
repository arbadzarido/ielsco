-- Recruitment 2027: the submitted video interviews were deleted from Storage once every final decision was recorded
-- and published (17 Dec 2026). The candidate keeps its video_upload metadata (name, size, duration) as history; this
-- column says the file itself is gone, so Company OS shows "deleted" instead of a player that can't load.
-- Idempotent.
alter table public.os_recruitment_candidates add column if not exists video_deleted_at timestamptz;

comment on column public.os_recruitment_candidates.video_deleted_at is
  'When the uploaded interview video (recruitment-videos bucket) was deleted. Metadata in video_upload is kept as history.';
