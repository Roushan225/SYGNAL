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
    name: "Raunak Srivastava",
    role: "Team Lead",
    summary: "Leads the SYGNAL team in the WeMakeDevs × AWS Winter Hacks.",
    initials: "RS",
  },
  {
    name: "Dev Chalana",
    role: "Technical Architect · AWS",
    summary: "Designed the system architecture and works on the AWS side.",
    initials: "DC",
  },
  {
    name: "Saima Akhtar",
    role: "Core Designer · Developer",
    summary: "Leads the design and handles part of the technical build.",
    initials: "SA",
  },
  {
    name: "Roushan Kumar",
    role: "Backend · AWS",
    summary: "Works on the backend and the AWS side.",
    initials: "RK",
  },
];
