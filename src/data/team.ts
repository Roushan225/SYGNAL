export type TeamMember = {
  name: string;
  role: string;
  summary: string;
  initials: string;
  // Optional verified links — leave undefined until confirmed by the member
  github?: string;
  linkedin?: string;
};

export const PROJECT_LINKS = {
  githubRepo: "https://github.com/sam9334545/SYGNAL",
  githubIssues: "https://github.com/sam9334545/SYGNAL/issues",
  // Add an official project email here only when confirmed:
  email: undefined as string | undefined,
};

export const TEAM_MEMBERS: TeamMember[] = [
  {
    name: "Dev Chalana",
    role: "Technical Lead",
    summary: "Project lead for SYGNAL in the WeMakeDevs × AWS Winter Hacks submission.",
    initials: "DC",
  },
  {
    name: "Raunak Srivastava",
    role: "Team Member",
    summary: "Core contributor to the SYGNAL fog-crash early-warning project.",
    initials: "RS",
  },
  {
    name: "Saima Akhtar",
    role: "Team Member",
    summary: "Core contributor to the SYGNAL web implementation and handover delivery.",
    initials: "SA",
  },
  {
    name: "Roushan Kumar",
    role: "Team Member",
    summary: "Core contributor to the SYGNAL fog-crash early-warning project.",
    initials: "RK",
  },
];
