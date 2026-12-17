import { PROJECT_LINKS } from "@/data/team";
import "./finale.css";

export default function Contact() {
  return (
    <section id="contact" className="fx fx-contact" aria-labelledby="contact-heading">
      <div className="fx-band">
        <div>
          <h2 id="contact-heading" className="fx-h fx-h-light">
            Help us make it <span>real.</span>
          </h2>
          <p className="fx-lede fx-lede-light">
            We are looking for feedback from AWS engineers, highway safety researchers and telecom developers. Open an issue, review the design, or talk to us about a field test.
          </p>
        </div>
        <div className="fx-actions">
          <a className="fx-btn" href={PROJECT_LINKS.githubRepo} target="_blank" rel="noopener noreferrer">
            View the repository <span aria-hidden>↗</span>
          </a>
          <a className="fx-btn fx-btn-ghost" href={PROJECT_LINKS.githubIssues} target="_blank" rel="noopener noreferrer">
            Send feedback <span aria-hidden>↗</span>
          </a>
          {PROJECT_LINKS.email && (
            <a className="fx-btn fx-btn-ghost" href={`mailto:${PROJECT_LINKS.email}`}>{PROJECT_LINKS.email}</a>
          )}
        </div>
      </div>
    </section>
  );
}
