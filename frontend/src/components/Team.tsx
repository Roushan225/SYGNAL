import { PROJECT_LINKS, TEAM_MEMBERS } from "@/data/team";
import "./finale.css";

export default function Team() {
  return (
    <section id="team" className="fx fx-team" aria-labelledby="team-heading">
      <h2 id="team-heading" className="fx-h">
        The team behind <span>SYGNAL.</span>
      </h2>
      <p className="fx-lede">Four builders, one idea: warn the cars behind before the fog hides the stop. Made for WeMakeDevs × AWS Winter Hacks.</p>
      <ul className="fx-roster">
        {TEAM_MEMBERS.map((m, i) => (
          <li key={m.name} className="fx-person" style={{ ["--i" as string]: i }}>
            <span className="fx-avatar" aria-hidden><b>{m.initials}</b></span>
            <h3>{m.name}</h3>
            <p className="fx-role">{m.role}</p>
            <p className="fx-sum">{m.summary}</p>
            <a href={m.github ?? PROJECT_LINKS.githubRepo} target="_blank" rel="noopener noreferrer">
              {m.github ? "GitHub" : "Project repository"} ↗
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
