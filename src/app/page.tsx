import Hero from "@/components/Hero";
import Story from "@/components/Story";
import Problem from "@/components/Problem";
import HowItWorks from "@/components/HowItWorks";

export default function Page() {
  return (
    <>
      <Hero />
      <main id="main-content">
        <Story />
        <Problem />
        <HowItWorks />
      </main>
    </>
  );
}
