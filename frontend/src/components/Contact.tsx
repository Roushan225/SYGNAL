import { PROJECT_LINKS } from "@/data/team";

export default function Contact() {
  return (
    <section id="contact" className="ed-section ed-tone" aria-labelledby="contact-heading">
      <div className="ed-wrap">
        <div className="contact-box">
          <div className="contact-copy">
            <p className="ed-eyebrow">04 · Contact &amp; Collaboration</p>
            <h2 id="contact-heading" className="ed-title">
              Feedback, safety research, and telecom collaboration.
            </h2>
            <p className="ed-lead">
              We welcome technical feedback from AWS reviewers, road-safety engineers, transport researchers, and telecom developers interested in zero-app highway hazard alerts.
            </p>
            <p className="ed-sublead">
              Open an issue or discussion in the project repository to inspect the simulation, review open architectural questions, or suggest field-validation partnerships.
            </p>
          </div>

          <div className="contact-actions">
            <a
              className="btn btn-lg"
              href={PROJECT_LINKS.githubRepo}
              target="_blank"
              rel="noopener noreferrer"
            >
              View GitHub repository
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                <path d="M5 13L13 5M7 5h6v6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
            <a
              className="contact-secondary"
              href={PROJECT_LINKS.githubIssues}
              target="_blank"
              rel="noopener noreferrer"
            >
              Submit feedback via GitHub Issues ↗
            </a>
            {PROJECT_LINKS.email && (
              <a className="contact-secondary" href={`mailto:${PROJECT_LINKS.email}`}>
                {PROJECT_LINKS.email}
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
