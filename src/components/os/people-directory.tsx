"use client";

// Organization & People Directory: org chart, profile cards and the self-service profile editor.
// Data: public.os_people_directory() (staff only) and os_person_divisions (staff only). Writes go through
// os_update_my_directory_profile(): your own preferred name, bio, links and photo. Role, department, manager and
// status are not editable here (founders change them in Admin / on the person page; the database enforces it).
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ExternalLink, Instagram, Linkedin, Mail, Trash2, UserRound, Users } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useOsMe } from "./OsProvider";
import { friendlyError, useQuery } from "./data";
import { ErrorLine, Field, Sheet, btn, btnGhost, btnPrimary, input, muted, panel, ring } from "./ui";
import { AVATAR_BUCKET, avatarFileError, prepareAvatar } from "@/lib/dashboard/avatar";
import { DEPARTMENTS, DIVISIONS } from "@/lib/os/org";
import { ROLE_LABEL } from "@/lib/os/types";
import { buildOrgChart, directReports, withApprentices, instagramHandle, missingFields, nameLines, normalizeSocial, placementOf, type DirectoryRow, type Membership, type OrgChart } from "@/lib/os/people-directory";
import { cn } from "@/lib/utils";

export interface PeopleData {
  rows: DirectoryRow[]; byId: Map<string, DirectoryRow>; memberships: Membership[]; chart: OrgChart;
}

/** One directory load per page (rows + division memberships). */
export function usePeopleDirectory() {
  const rows = useQuery<DirectoryRow[]>((s) => s.rpc("os_people_directory"), []);
  const divs = useQuery<Membership[]>((s) => s.from("os_person_divisions").select("person_id, division_id, is_manager"), []);
  const data = useMemo<PeopleData | null>(() => {
    if (!rows.data || !divs.data) return null;
    const memberships = withApprentices(rows.data, divs.data);
    return { rows: rows.data, byId: new Map(rows.data.map((r) => [r.person_id, r])), memberships, chart: buildOrgChart(rows.data, memberships) };
  }, [rows.data, divs.data]);
  return { data, error: rows.error ?? divs.error, loading: rows.loading || divs.loading, reload: () => { rows.reload(); divs.reload(); } };
}

export function photoUrl(supabase: SupabaseClient, r: Pick<DirectoryRow, "photo_path" | "account_photo_url">): string | null {
  if (r.photo_path) return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(r.photo_path).data.publicUrl;
  return r.account_photo_url;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/** Profile photo, or a neutral placeholder with initials. Lazy-loaded; one URL per person, cached by the browser. */
export function PersonPhoto({ row, size = 40, className }: { row: Pick<DirectoryRow, "full_name" | "preferred_name" | "photo_path" | "account_photo_url">; size?: number; className?: string }) {
  const { supabase } = useOsMe();
  const src = photoUrl(supabase, row);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const name = row.preferred_name || row.full_name;
  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small avatars from Supabase Storage / Google; next/image would re-host them
      <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full bg-[#E8EDF2] object-cover", className)} style={{ width: size, height: size }} />
    );
  }
  return (
    <span aria-hidden="true" className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-[#E8EDF2] font-semibold text-[#2F4157]", className)}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}>
      {initials(name) || <UserRound size={size * 0.5} />}
    </span>
  );
}

const roleText = (r: DirectoryRow) => r.title || ROLE_LABEL[r.org_role as keyof typeof ROLE_LABEL] || r.org_role;

/** Compact person chip used in the org chart. */
function ChartPerson({ row, onOpen, emphasis, note }: { row: DirectoryRow; onOpen: (id: string) => void; emphasis?: boolean; note?: string }) {
  const [name] = nameLines(row);
  return (
    <button type="button" onClick={() => onOpen(row.person_id)} data-testid={`org-person-${row.person_id}`}
      className={cn("flex w-full min-w-0 items-center gap-2.5 rounded-lg border bg-white px-2.5 py-2 text-left hover:border-[#577E90] hover:bg-[#F7F9FB]", ring,
        emphasis ? "border-[#C9D3DE]" : "border-[#E6E9EE]")}>
      <PersonPhoto row={row} size={emphasis ? 40 : 32} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-[#1F2D3D]">{name}</span>
        <span className={cn("block truncate text-xs", muted)}>{roleText(row)}{note ? ` · ${note}` : ""}</span>
      </span>
      {row.status === "onboarding" && <span className="rounded bg-[#FFF4E0] px-1.5 py-0.5 text-[10px] font-medium text-[#8A5A00]">Onboarding</span>}
    </button>
  );
}

/** The visual hierarchy: leadership, then each department (lead → divisions → manager → members). */
export function OrgChartView({ data, onOpen }: { data: PeopleData; onOpen: (id: string) => void }) {
  const { chart, byId } = data;
  const get = (id: string) => byId.get(id)!;
  const reportsToLabel = (id: string) => { const m = get(id).manager_person_id; return m && byId.get(m) ? `reports to ${nameLines(byId.get(m)!)[0]}` : undefined; };
  return (
    <div className="space-y-6" data-testid="os-org-chart">
      <section aria-labelledby="org-leadership">
        <h2 id="org-leadership" className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#66768A]">Leadership</h2>
        <div className="flex flex-col items-center">
          <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
            {chart.leadership.map((id, i) => <ChartPerson key={id} row={get(id)} onOpen={onOpen} emphasis note={i > 0 ? reportsToLabel(id) : undefined} />)}
          </div>
          <span aria-hidden="true" className="h-5 w-px bg-[#C9D3DE]" />
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        {chart.departments.map((d) => (
          <section key={d.key} aria-labelledby={`org-${d.key}`} className={cn(panel, "overflow-hidden")} data-testid={`org-dept-${d.key}`}>
            <div className="bg-[#2F4157] px-4 py-3 text-white">
              <h2 id={`org-${d.key}`} className="text-base font-semibold">{d.name}</h2>
              <p className="text-xs text-[#D5DEE6]">
                Led by {d.leadIds.length ? d.leadIds.map((id) => nameLines(get(id))[0]).join(", ") : "—"} ({d.leadTitle}) · {DEPARTMENTS.find((x) => x.key === d.key)?.purpose}
              </p>
            </div>
            <ol className="divide-y divide-[#EEF1F5]">
              {d.divisions.map((dv) => (
                <li key={dv.id} className="px-4 py-3" data-testid={`org-div-${dv.code}`}>
                  <div className="mb-2 flex items-baseline gap-2">
                    <Link href={`/os/d/${dv.code.toLowerCase()}`} className="text-sm font-semibold text-[#1F2D3D] hover:underline">{dv.name}</Link>
                    <span className={cn("text-xs", muted)}>{dv.managers.length + dv.members.length} {dv.managers.length + dv.members.length === 1 ? "person" : "people"}</span>
                  </div>
                  {dv.managers.length ? (
                    <div className="space-y-2">
                      {dv.managers.map((id) => <ChartPerson key={id} row={get(id)} onOpen={onOpen} emphasis note="Manager" />)}
                    </div>
                  ) : <p className={cn("text-xs", muted)}>Manager not assigned yet.</p>}
                  {!!dv.members.length && (
                    <ul className="ml-4 mt-2 space-y-2 border-l border-[#D8DFE7] pl-3" aria-label={`${dv.name} team`}>
                      {dv.members.map((id) => {
                        const r = get(id);
                        const dual = r.org_role === "manager" ? "also manages another division" : r.org_role === "apprentice" ? "Apprentice" : undefined;
                        return <li key={id}><ChartPerson row={r} onOpen={onOpen} note={dual} /></li>;
                      })}
                    </ul>
                  )}
                  {!dv.members.length && !!dv.managers.length && <p className={cn("ml-4 mt-2 border-l border-[#D8DFE7] pl-3 text-xs", muted)}>No team members yet.</p>}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      {!!chart.otherDivisions.length && (
        <section className={cn(panel, "p-4")}>
          <h2 className="mb-2 text-sm font-semibold">Other teams</h2>
          {chart.otherDivisions.map((dv) => (
            <div key={dv.id} className="mb-3">
              <p className={cn("mb-1 text-xs", muted)}>{dv.id}</p>
              <div className="grid gap-2 sm:grid-cols-2">{[...dv.managers, ...dv.members].map((id) => <ChartPerson key={id} row={get(id)} onOpen={onOpen} />)}</div>
            </div>
          ))}
        </section>
      )}
      {!!chart.unassigned.length && (
        <section className={cn(panel, "p-4")}>
          <h2 className="mb-1 text-sm font-semibold">Not in a division yet</h2>
          <p className={cn("mb-2 text-xs", muted)}>A founder adds people to a division in Admin → People.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{chart.unassigned.map((id) => <ChartPerson key={id} row={get(id)} onOpen={onOpen} />)}</div>
        </section>
      )}
    </div>
  );
}

/** Profile card for the directory grid. */
export function PersonCard({ row, data, onOpen }: { row: DirectoryRow; data: PeopleData; onOpen: (id: string) => void }) {
  const [name, full] = nameLines(row);
  const place = placementOf(row.person_id, data.memberships);
  const mgr = row.manager_person_id ? data.byId.get(row.manager_person_id) : null;
  return (
    <button type="button" onClick={() => onOpen(row.person_id)} data-testid={`people-card-${row.person_id}`}
      className={cn(panel, "flex h-full flex-col items-center p-4 text-center hover:border-[#577E90]", ring)}>
      <PersonPhoto row={row} size={72} />
      <span className="mt-3 block text-sm font-semibold text-[#1F2D3D]">{name}</span>
      {full && <span className={cn("block text-xs", muted)}>{full}</span>}
      <span className="mt-0.5 block text-xs text-[#3A4B60]">{roleText(row)}</span>
      <span className={cn("mt-2 block text-xs", muted)}>
        {place.divisions.length ? place.divisions.map((d) => `${d.def?.name ?? d.division_id}${d.is_manager ? " (manager)" : ""}`).join(" · ") : row.org_role === "founder" ? "Leadership" : "No division yet"}
      </span>
      {mgr && <span className={cn("mt-1 block text-xs", muted)}>Reports to {nameLines(mgr)[0]}</span>}
    </button>
  );
}

/** Read-only profile in a side sheet, with a link to the full person page. */
export function PersonSheet({ id, data, onClose, onEdit }: { id: string | null; data: PeopleData; onClose: () => void; onEdit: () => void }) {
  const { me } = useOsMe();
  const row = id ? data.byId.get(id) : null;
  if (!row) return null;
  const [name, full] = nameLines(row);
  const place = placementOf(row.person_id, data.memberships);
  const mgr = row.manager_person_id ? data.byId.get(row.manager_person_id) : null;
  const reports = directReports(data.rows, row.person_id);
  const isSelf = me.person.id === row.person_id;
  return (
    <Sheet open title={name} onClose={onClose}
      footer={<>
        {isSelf && <button type="button" className={btnPrimary} onClick={onEdit}>Edit my profile</button>}
        <Link href={`/os/people/${row.person_id}`} className={btn}>Open full profile</Link>
      </>}>
      <div className="flex items-center gap-4" data-testid="person-sheet">
        <PersonPhoto row={row} size={88} />
        <div className="min-w-0">
          <p className="text-lg font-semibold text-[#1F2D3D]">{name}</p>
          {full && <p className={cn("text-sm", muted)}>{full}</p>}
          <p className="text-sm text-[#3A4B60]">{roleText(row)}</p>
          {row.status === "onboarding" && <p className="mt-1 text-xs font-medium text-[#8A5A00]">Onboarding</p>}
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        <dt className={muted}>Department</dt>
        <dd>{place.departments.map((k) => DEPARTMENTS.find((d) => d.key === k)?.name ?? k).join(", ") || (row.org_role === "founder" ? "Leadership" : "—")}</dd>
        <dt className={muted}>Division</dt>
        <dd>{place.divisions.map((d) => `${d.def?.name ?? d.division_id}${d.is_manager ? " (manager)" : ""}`).join(", ") || "—"}</dd>
        <dt className={muted}>Reports to</dt>
        <dd>{mgr ? <button type="button" className="font-medium text-[#2F4157] hover:underline" onClick={() => window.dispatchEvent(new CustomEvent("os-open-person", { detail: mgr.person_id }))}>{nameLines(mgr)[0]}</button> : "—"}</dd>
        {!!reports.length && <>
          <dt className={muted}>Direct reports</dt>
          <dd>{reports.map((r, i) => <span key={r.person_id}>{i ? ", " : ""}<button type="button" className="font-medium text-[#2F4157] hover:underline" onClick={() => window.dispatchEvent(new CustomEvent("os-open-person", { detail: r.person_id }))}>{nameLines(r)[0]}</button></span>)}</dd>
        </>}
        {row.work_email && <>
          <dt className={muted}>Work email</dt>
          <dd className="min-w-0"><a href={`mailto:${row.work_email}`} className="inline-flex items-center gap-1 break-all font-medium text-[#2F4157] hover:underline"><Mail size={13} aria-hidden="true" />{row.work_email}</a></dd>
        </>}
      </dl>
      <SocialLinks row={row} className="mt-4" />
      <div className="mt-5">
        <h3 className="text-xs font-medium text-[#66768A]">About</h3>
        {row.bio ? <p className="mt-1 whitespace-pre-wrap text-sm">{row.bio}</p>
          : <p className={cn("mt-1 text-sm", muted)}>{isSelf ? "Add a short introduction so your colleagues know you." : "No introduction yet."}</p>}
      </div>
    </Sheet>
  );
}

export function SocialLinks({ row, className }: { row: DirectoryRow; className?: string }) {
  if (!row.linkedin_url && !row.instagram_url) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {row.linkedin_url && <a href={row.linkedin_url} target="_blank" rel="noopener noreferrer" className={btn}><Linkedin size={15} aria-hidden="true" />LinkedIn<ExternalLink size={12} aria-hidden="true" /></a>}
      {row.instagram_url && <a href={row.instagram_url} target="_blank" rel="noopener noreferrer" className={btn}><Instagram size={15} aria-hidden="true" />{instagramHandle(row.instagram_url)}<ExternalLink size={12} aria-hidden="true" /></a>}
    </div>
  );
}

const MAX_BIO = 600;

/** Edit your own directory profile: photo, preferred name, bio, LinkedIn, Instagram. */
export function EditMyProfileSheet({ open, row, onClose, onSaved }: { open: boolean; row: DirectoryRow | null; onClose: () => void; onSaved: () => void }) {
  const { supabase, me } = useOsMe();
  const [form, setForm] = useState({ preferred_name: "", bio: "", linkedin: "", instagram: "" });
  const [photo, setPhoto] = useState<{ blob: Blob; ext: string; preview: string } | null>(null);
  const [clearPhoto, setClearPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !row) return;
    setForm({ preferred_name: row.preferred_name ?? "", bio: row.bio ?? "", linkedin: row.linkedin_url ?? "", instagram: row.instagram_url ? instagramHandle(row.instagram_url)! : "" });
    setPhoto(null); setClearPhoto(false); setError(null);
  }, [open, row]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.preview); }, [photo]);
  if (!open || !row) return null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const bad = avatarFileError(file);
    if (bad) return setError(bad);
    try {
      const p = await prepareAvatar(file);
      setPhoto({ ...p, preview: URL.createObjectURL(p.blob) }); setClearPhoto(false); setError(null);
    } catch { setError("That file couldn't be read as an image. Try a JPG or PNG."); }
  };

  // Prefill links and bio from your own Elco-Pass member profile (you can read your own row only).
  const importElcoPass = async () => {
    const { data } = await supabase.from("member_profiles").select("bio, linkedin_url, instagram_url").eq("user_id", me.person.user_id).maybeSingle();
    if (!data) return setError("No Elco-Pass profile details found for your account.");
    setForm((f) => ({ ...f, bio: f.bio || (data.bio ?? "").slice(0, MAX_BIO), linkedin: f.linkedin || (data.linkedin_url ?? ""), instagram: f.instagram || (data.instagram_url ?? "") }));
  };

  const save = async () => {
    const li = normalizeSocial("linkedin", form.linkedin), ig = normalizeSocial("instagram", form.instagram);
    if (!li.ok) return setError(li.error);
    if (!ig.ok) return setError(ig.error);
    setBusy(true); setError(null);
    const bucket = supabase.storage.from(AVATAR_BUCKET);
    let newPath: string | null = null;
    try {
      if (photo) {
        const rand = (crypto.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, "");
        newPath = `${me.person.user_id}/os-${rand}.${photo.ext}`;
        const up = await bucket.upload(newPath, photo.blob, { contentType: photo.blob.type, upsert: false, cacheControl: "31536000" });
        if (up.error) throw new Error("The photo upload failed. Check your connection and try again.");
      }
      const { error: e } = await supabase.rpc("os_update_my_directory_profile", {
        p_preferred_name: form.preferred_name, p_bio: form.bio, p_linkedin: li.value ?? "", p_instagram: ig.value ?? "",
        p_photo_path: newPath, p_clear_photo: clearPhoto,
      });
      if (e) throw new Error(friendlyError(e.message) === "Something went wrong. Please try again." ? e.message : friendlyError(e.message));
      // The old uploaded photo is no longer used: remove it so it doesn't keep taking storage.
      if ((newPath || clearPhoto) && row.photo_path && row.photo_path !== newPath) await bucket.remove([row.photo_path]);
      onSaved();
    } catch (err) {
      if (newPath) await bucket.remove([newPath]);
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally { setBusy(false); }
  };

  const previewRow = { ...row, preferred_name: form.preferred_name || null, photo_path: clearPhoto ? null : row.photo_path };
  return (
    <Sheet open title="Edit my profile" onClose={onClose}
      footer={<>
        <button type="button" className={btn} onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className={btnPrimary} onClick={save} disabled={busy} data-testid="profile-save">{busy ? "Saving…" : "Save profile"}</button>
      </>}>
      <div className="space-y-4" data-testid="edit-my-profile">
        <div className="flex items-center gap-4">
          {photo
            // eslint-disable-next-line @next/next/no-img-element -- local preview of the resized photo
            ? <img src={photo.preview} alt="" width={80} height={80} className="h-20 w-20 rounded-full object-cover" />
            : <PersonPhoto row={previewRow} size={80} />}
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a profile photo" onChange={(e) => pick(e.target.files?.[0])} />
            <button type="button" className={btn} onClick={() => fileRef.current?.click()}><Camera size={15} aria-hidden="true" />{row.photo_path || photo ? "Change photo" : "Upload photo"}</button>
            {(row.photo_path && !clearPhoto) || photo ? (
              <button type="button" className={btnGhost} onClick={() => { setPhoto(null); setClearPhoto(!!row.photo_path); }}><Trash2 size={15} aria-hidden="true" />Remove</button>
            ) : null}
          </div>
        </div>
        <p className={cn("-mt-2 text-xs", muted)}>JPG, PNG or WebP. It is cropped to a square and resized in your browser. Without one, your Google account photo is shown.</p>
        <Field label="Preferred name" hint={`Shown first in the directory. Your full name (${row.full_name}) stays on your record.`}>
          {(id) => <input id={id} className={input} maxLength={60} value={form.preferred_name} onChange={(e) => setForm({ ...form, preferred_name: e.target.value })} placeholder={row.full_name.split(" ")[0]} />}
        </Field>
        <Field label="Short introduction" hint={`${form.bio.length}/${MAX_BIO}. What you work on, what you're good at, what you'd like help with.`}>
          {(id) => <textarea id={id} className={cn(input, "min-h-28")} maxLength={MAX_BIO} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />}
        </Field>
        <Field label="LinkedIn">
          {(id) => <input id={id} className={input} inputMode="url" value={form.linkedin} onChange={(e) => setForm({ ...form, linkedin: e.target.value })} placeholder="https://www.linkedin.com/in/your-name" />}
        </Field>
        <Field label="Instagram">
          {(id) => <input id={id} className={input} value={form.instagram} onChange={(e) => setForm({ ...form, instagram: e.target.value })} placeholder="@yourname" />}
        </Field>
        <button type="button" className={cn(btnGhost, "px-0")} onClick={importElcoPass}>Fill empty fields from my Elco-Pass profile</button>
        <div className={cn("rounded-lg bg-[#F5F7FA] p-3 text-xs", muted)}>
          <p className="flex items-center gap-1.5 font-medium text-[#3A4B60]"><Users size={13} aria-hidden="true" />Who sees this</p>
          <p className="mt-1">Everyone with a Company OS staff account. Your job title, department, manager and status are set by the founders and your manager, so they aren&apos;t editable here.</p>
        </div>
        <ErrorLine message={error} />
      </div>
    </Sheet>
  );
}

/** "Complete your profile" nudge for the signed-in person. */
export function CompleteProfileNudge({ row, onEdit }: { row: DirectoryRow | undefined; onEdit: () => void }) {
  if (!row) return null;
  const missing = missingFields(row);
  if (!missing.length) return null;
  return (
    <div className={cn(panel, "mb-4 flex flex-wrap items-center gap-3 p-3")} data-testid="complete-profile">
      <PersonPhoto row={row} size={36} />
      <p className="min-w-0 flex-1 text-sm">Complete your profile so colleagues can get to know you. Missing: {missing.join(", ")}.</p>
      <button type="button" className={btnPrimary} onClick={onEdit}>Complete profile</button>
    </div>
  );
}

export const DIVISION_OPTIONS = DIVISIONS.map((d) => ({ value: d.id, label: d.name }));
export const DEPARTMENT_OPTIONS = DEPARTMENTS.map((d) => ({ value: d.key, label: d.name }));
