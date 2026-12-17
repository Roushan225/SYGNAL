import Hero from "@/components/Hero";
import Story from "@/components/Story";
import Problem from "@/components/Problem";

export default function Page() {
  return (
    <>
      <Hero />
      <main id="main-content">
        <Story />
        <Problem />
      </main>
    </>
  );
}
