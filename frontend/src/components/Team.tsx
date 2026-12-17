import { PROJECT_LINKS, TEAM_MEMBERS } from "@/data/team";

export default function Team() {
  return (
    <section id="team" className="ed-section ed-paper" aria-labelledby="team-heading">
      <div className="ed-wrap">
        <div className="ed-head">
          <div>
            <p className="ed-eyebrow">03 · Team</p>
            <h2 id="team-heading" className="ed-title">
              Built for WeMakeDevs × AWS Winter Hacks.
            </h2>
          </div>
          <div className="ed-lead-col">
            <p className="ed-lead">
              SYGNAL is developed by a four-person student/builder team focused on highway visibility safety and zero-app emergency alerts.
            </p>
            <p className="ed-sublead">
              Only verified team roles are listed below; individual social profiles and institutional details can be added in <code>frontend/src/data/team.ts</code>.
            </p>
          </div>
        </div>

        <div className="team-grid">
          {TEAM_MEMBERS.map((member) => (
            <article key={member.name} className="team-card">
              <div className="team-card-head">
                <div className="team-avatar" aria-hidden>
                  {member.initials}
                </div>
                <div>
                  <h3 className="team-name">{member.name}</h3>
                  <p className="team-role">{member.role}</p>
                </div>
              </div>
              <p className="team-summary">{member.summary}</p>
              <div className="team-links">
                {member.github && (
                  <a href={member.github} target="_blank" rel="noopener noreferrer">
                    GitHub ↗
                  </a>
                )}
                {member.linkedin && (
                  <a href={member.linkedin} target="_blank" rel="noopener noreferrer">
                    LinkedIn ↗
                  </a>
                )}
                {!member.github && !member.linkedin && (
                  <a href={PROJECT_LINKS.githubRepo} target="_blank" rel="noopener noreferrer">
                    Project repository ↗
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
