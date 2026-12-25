import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Instagram, Linkedin } from "lucide-react";
import Footer from "@/components/footer";
import { body, btnPrimary, btnSecondary, card, container, eyebrow, h1, h2, h3, lead, pill, section, siteRoot, textLink } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { divisions } from "@/data/careers/divisions";
import { RECRUITMENT } from "@/data/careers/recruitment";

// /careers between intakes (CAREERS_PUBLIC = false): recruitment is closed, what the team does, and where the next
// intake is announced. No application link, open roles or dates for a next intake that has not been decided.
export function CareersClosed() {
  return (
    <div className={cn(siteRoot, "min-h-screen overflow-x-hidden bg-white text-[#1A2534]")} data-testid="careers-closed">
      <section className="bg-white pb-[56px] pt-[40px] md:pb-[80px] md:pt-[64px]" aria-labelledby="hero">
        <div className={cn(container, "grid items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16")}>
          <div>
            <p className={eyebrow}>Careers at IELSco &amp; Elco AI</p>
            <h1 id="hero" className={cn(h1, "mt-4")}>Recruitment is closed for now</h1>
            <p className={cn(lead, "mt-6 max-w-[580px]")}>
              Thank you to everyone who applied to join the 2027 team. We are not accepting new applications at the moment.
            </p>
            <p className={cn(pill, "mt-6")} data-testid="recruitment-status">2027 applications closed on {RECRUITMENT.closesLabel}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href={RECRUITMENT.instagram.ielsco.url} target="_blank" rel="noopener noreferrer" className={btnPrimary}><Instagram size={18} aria-hidden="true" /> Follow {RECRUITMENT.instagram.ielsco.handle}</a>
              <a href={RECRUITMENT.linkedin.ielsco.url} target="_blank" rel="noopener noreferrer" className={btnSecondary}><Linkedin size={18} aria-hidden="true" /> IELSco on LinkedIn</a>
            </div>
            <p className={cn(body, "mt-4 max-w-[520px]")}>We will announce the next intake there and on this page. The date is not set yet.</p>
          </div>
          <div className="relative aspect-[16/11] overflow-hidden rounded-[28px] border border-[#E6E9EE]">
            <Image src="/images/careers/2027/team-expo.webp" alt="The IELSco team at the UTM Malaysia–Japan Industrial & Innovation Expo 2026" fill priority sizes="(max-width: 1024px) 100vw, 560px" className="object-cover" />
          </div>
        </div>
      </section>

      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="team">
        <div className={container}>
          <h2 id="team" className={h2}>How our team works</h2>
          <p className={cn(lead, "mt-4 max-w-[680px]")}>
            University students help run IELSco and Elco AI. Everyone works remotely, alongside their studies, in one of {divisions.length} divisions.
          </p>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {divisions.map((d) => (
              <li key={d.slug} className={cn(card, "p-6")}>
                <h3 className={h3}>{d.title}</h3>
                <p className={cn(body, "mt-2")}>{d.roles.map((r) => r.title).join(", ")}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={cn(section, "border-t border-[#E6E9EE]")} aria-labelledby="meanwhile">
        <div className={container}>
          <h2 id="meanwhile" className={h2}>What you can do now</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            <div>
              <h3 className={h3}>Practise with us</h3>
              <p className={cn(body, "mt-2")}>Join IELS Circle, our free English speaking community, and get to know the people behind it.</p>
              <a href="https://circle.ielsco.com" className={cn(textLink, "mt-3 inline-flex items-center gap-1.5")}>Join IELS Circle <ArrowRight size={16} aria-hidden="true" /></a>
            </div>
            <div>
              <h3 className={h3}>Prepare your English for work</h3>
              <p className={cn(body, "mt-2")}>Step Up is our career English and internship readiness programme.</p>
              <Link href="/step-up" className={cn(textLink, "mt-3 inline-flex items-center gap-1.5")}>See Step Up <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
            <div>
              <h3 className={h3}>Find other opportunities</h3>
              <p className={cn(body, "mt-2")}>Browse scholarships, programmes and jobs abroad that we have collected.</p>
              <Link href="/opportunities" className={cn(textLink, "mt-3 inline-flex items-center gap-1.5")}>See opportunities <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </div>
          <p className={cn(body, "mt-12")}>Applied for the 2027 team and have a question? Write to <a href="mailto:hello@ielsco.com" className={textLink}>hello@ielsco.com</a>.</p>
        </div>
      </section>
      <Footer />
    </div>
  );
}
