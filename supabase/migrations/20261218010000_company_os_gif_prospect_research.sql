-- GIF Summer 2027 partnership prospects: public research of 29 Nov 2026 (Business division, PRJ-0033).
--
-- Only facts read on the organisation's own pages are stored as facts; everything else says it is unknown. No contact
-- person is named and no email is guessed: where only a general office inbox is published, it is stored as
-- "general_inbox". Every prospect stays in Research until the PIC confirms a route and completes the readiness
-- checklist. Fills empty fields only (coalesce), so nothing the team already entered is overwritten. Idempotent.

do $$
declare r record;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'os_partnerships' and column_name = 'contact_email_status') then return; end if;
  alter table public.os_partnerships disable trigger user;
  for r in select * from (values
    -- id, country, website, department, email, email_status, phone, channel, rationale, concept, offer, need, strategy, sources, notes
    ('OPP-0004', 'Singapore', 'https://nus.edu.sg/gro', 'Global Relations Office (NUS Global)', null, 'not_found', null, 'web_form',
     'Leading university in the Singapore leg of GIF Summer 2027; GIF 2026 already had an NUS ecosystem partners announcement, so there may be an existing relationship to build on.',
     'Campus visit and a short session with NUS students or a global-engagement speaker for the GIF delegation.',
     'A delegation of Indonesian university students (GIF Summer 2027), co-branded programme content and a recap report.',
     'A campus visit slot, a venue or speaker, and permission to mention NUS in GIF materials once agreed.',
     'Ask the founders first which NUS contact was involved in GIF 2026; use that introduction. Otherwise the official NUS Global enquiry form.',
     'https://nus.edu.sg/gro/contact (enquiry form; the page did not render for automated reading on 29 Nov 2026)',
     'No named contact or office email confirmed. General NUS line on public directories: +65 6516 6666 (not the GRO line). Verify on the GRO contact page in a browser.'),
    ('OPP-0005', 'Malaysia', 'https://international.um.edu.my', 'International Relations Centre (IRC)', 'international@um.edu.my', 'general_inbox', '+603 7967 3423', 'email',
     'Top Malaysian university for the Kuala Lumpur leg; has an International Relations Centre with published liaison officers.',
     'Campus visit and a meet-up with UM students or the Indonesian student association at UM.',
     'A delegation of Indonesian university students (GIF Summer 2027), co-branded content and a recap report.',
     'A visit slot, a room for a session, and a contact for logistics on the day.',
     'Email the IRC general inbox with a one-page summary and ask for the right liaison officer.',
     'https://international.um.edu.my/welcome-to-international-relations-office-universiti-malaya ; https://international.um.edu.my/iro-liaison-officers',
     'Email and phone read on the IRC page on 29 Nov 2026. No individual contact chosen yet (see the liaison officers page).'),
    ('OPP-0006', 'Malaysia', 'https://international.utm.my', 'UTM International', 'international@utm.my', 'general_inbox', '+6 07-553 3333', 'email',
     'UTM runs short-term inbound mobility programmes; city (KL or Johor Bahru) depends on GIF-DEC-002.',
     'Short campus programme or visit hosted by UTM International, possibly under its short-term inbound mobility offer.',
     'A delegation of Indonesian university students (GIF Summer 2027) and co-branded content.',
     'Confirmation of campus (KL or Johor Bahru), a visit slot and any programme fee.',
     'Decide the city first (GIF-DEC-002), then email UTM International; programme-specific inboxes exist (globaleducation@utm.my).',
     'https://international.utm.my/call-for-application/ ; https://international.utm.my/short-term-utm-inbound-mobility-programs/',
     'General inbox and phone read on the UTM International page on 29 Nov 2026. Other published inboxes are programme-specific. No named contact.'),
    ('OPP-0007', 'Thailand', 'https://www.inter.chula.ac.th', 'Office of International Affairs and Global Network', 'int.off@chula.ac.th', 'general_inbox', '+66 2218 3333', 'email',
     'Leading Thai university for the Bangkok leg; the international office has a visit request process.',
     'Campus visit or session through the office''s visit request route.',
     'A delegation of Indonesian university students (GIF Summer 2027) and co-branded content.',
     'A visit slot and a contact for the day.',
     'Use the visit request on the contact page, copying the general inbox.',
     'https://www.inter.chula.ac.th/about/contact-us',
     'Email and phone read on the office contact page on 29 Nov 2026. No named contact.'),
    ('OPP-0008', 'Singapore', null, 'PPI Singapura (Perhimpunan Pelajar Indonesia di Singapura)', null, 'not_found', null, 'referral',
     'Indonesian student association in Singapore; natural host for meet-ups and local help for an Indonesian delegation.',
     'Meet-up between the GIF delegation and Indonesian students in Singapore; student buddies.',
     'Visibility for PPI Singapura with GIF participants and co-branded content.',
     'Student volunteers or buddies and a meet-up venue.',
     'Ask KBRI Singapura or PPI Dunia for the current committee contact; do not use third-party directories.',
     'Search on 29 Nov 2026 found only third-party directories (not used). ppis.sg is a different organisation (Persatuan Pemudi Islam Singapura).',
     'Official website and contact not found. Do not confuse with ppis.sg.'),
    ('OPP-0009', 'Malaysia', null, 'PPI Malaysia / campus branches (e.g. PPI UTM, PPI UM)', null, 'not_found', null, 'instagram',
     'Indonesian student association in Malaysia with campus branches; hosted the PPI Dunia symposium in 2019.',
     'Meet-up and student buddies for the Malaysia leg, through the branch at the host campus.',
     'Visibility with GIF participants and co-branded content.',
     'Student volunteers and a meet-up venue.',
     'Contact the branch at the chosen host campus through its official social account once the city is decided.',
     'malaysia.ppi.id did not resolve on 29 Nov 2026. A PPI Malaysia post lists Instagram @ppi_malaysia (not verified as current).',
     'No verified website or email. Verify the Instagram account is official before messaging.'),
    ('OPP-0010', 'Thailand', 'https://thailand.ppi.id', 'PERMITHA (PPI Thailand)', 'sekretaris.permitha@gmail.com', 'published_official', null, 'email',
     'The Indonesian student association in Thailand; publishes a secretariat inbox and a LINE account on its site.',
     'Meet-up and student buddies for the Bangkok leg.',
     'Visibility with GIF participants and co-branded content.',
     'Student volunteers and a meet-up venue.',
     'Email the secretariat inbox published on thailand.ppi.id with a short introduction.',
     'https://thailand.ppi.id/ (secretariat email and LINE ID @380nbiwf, read 29 Nov 2026)',
     'Organisation inbox published on its official site (a Gmail address run by the association, not a personal one).'),
    ('OPP-0011', 'Singapore', null, null, null, 'unknown', null, null,
     'Student clubs at the Singapore host campus can run joint sessions with the delegation.', null, null, null,
     'Pick the host campus first, then find clubs through the university''s official student-life pages.', null, 'Not researched yet: depends on the host campus.'),
    ('OPP-0012', 'Malaysia', null, null, null, 'unknown', null, null,
     'Student council or clubs at the Malaysia host campus.', null, null, null,
     'Pick the host campus (GIF-DEC-002), then use its official student-affairs pages.', null, 'Not researched yet: depends on the host campus.'),
    ('OPP-0013', 'Thailand', null, null, null, 'unknown', null, null,
     'Student government or clubs at the Thailand host campus.', null, null, null,
     'Pick the host campus, then use its official student-affairs pages.', null, 'Not researched yet: depends on the host campus.'),
    ('OPP-0014', 'Regional', null, null, null, 'unknown', null, null,
     'Youth networks with local chapters could co-host a session; relevance still to be checked.', null, null, null,
     'Check whether a network has chapters at the host campuses before contacting anyone.', null, 'Idea only. No organisation chosen.'),
    ('OPP-0015', 'Singapore', null, null, null, 'unknown', null, null,
     'A paid local coordinator or DMC would handle on-the-ground logistics (GIF-RES-022).', null, null, 'Quotes from two or three licensed providers.',
     'Shortlist licensed providers and ask for quotes; this is a vendor, not a partner.', null, 'No provider researched yet.'),
    ('OPP-0016', 'Malaysia', null, null, null, 'unknown', null, null,
     'A paid local coordinator or DMC for the Malaysia leg (GIF-RES-022).', null, null, 'Quotes from two or three licensed providers.',
     'Shortlist licensed providers and ask for quotes.', null, 'No provider researched yet.'),
    ('OPP-0017', 'Thailand', null, null, null, 'unknown', null, null,
     'A paid local coordinator or DMC for the Thailand leg (GIF-RES-022).', null, null, 'Quotes from two or three licensed providers.',
     'Shortlist licensed providers and ask for quotes.', null, 'No provider researched yet.'),
    ('OPP-0018', 'Singapore → Malaysia', null, null, null, 'unknown', null, null,
     'Cross-border coach for the Singapore → Malaysia transfer (GIF-RES-005).', null, null, 'Quotes for the group size and dates.',
     'Shortlist licensed operators and compare quotes.', null, 'No operator researched yet.'),
    ('OPP-0019', 'Singapore, Malaysia, Thailand', null, 'KBRI Singapura · KBRI Kuala Lumpur · KBRI Bangkok', null, 'not_found', null, 'embassy_channel',
     'Embassies are the emergency contact for Indonesian citizens abroad; a contact sheet is needed, not a partnership request.',
     'Emergency contact sheet for the delegation; optional courtesy notice of the visit.', null, 'Verified emergency numbers and addresses.',
     'Build the contact sheet from each embassy''s official kemlu.go.id page.',
     'https://kemlu.go.id/singapore/en (did not render for automated reading on 29 Nov 2026)',
     'Address on public listings for KBRI Singapura: 7 Chatsworth Road, Singapore 249761 (verify on kemlu.go.id). No contact details stored until verified.')
  ) as t(id, country, website, dept, email, email_status, phone, channel, rationale, concept, offer, need, strategy, sources, notes) loop
    update public.os_partnerships x set
      country = coalesce(x.country, r.country), website = coalesce(x.website, r.website), contact_department = coalesce(x.contact_department, r.dept),
      contact_email = coalesce(x.contact_email, r.email),
      contact_email_status = case when x.contact_email_status = 'unknown' then r.email_status else x.contact_email_status end,
      contact_phone = coalesce(x.contact_phone, r.phone), channel = coalesce(x.channel, r.channel), rationale = coalesce(x.rationale, r.rationale),
      collaboration_concept = coalesce(x.collaboration_concept, r.concept), we_offer = coalesce(x.we_offer, r.offer), we_need = coalesce(x.we_need, r.need),
      strategy = coalesce(x.strategy, r.strategy), source_links = coalesce(x.source_links, r.sources), research_notes = coalesce(x.research_notes, r.notes),
      next_action = case when x.next_action = 'Research the official contact route' then coalesce(r.strategy, x.next_action) else x.next_action end,
      partner_category = coalesce(x.partner_category, case when r.id in ('OPP-0015', 'OPP-0016', 'OPP-0017', 'OPP-0018') then 'corporate' end)
    where x.id = r.id and x.related_project_id = 'PRJ-0033' and x.lifecycle_stage = 'research';
  end loop;
  alter table public.os_partnerships enable trigger user;
end $$;
