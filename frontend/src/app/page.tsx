import Hero from "@/components/Hero";
import Story from "@/components/Story";
import Problem from "@/components/Problem";
import HowItWorks from "@/components/HowItWorks";
import Team from "@/components/Team";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";

export default function Page() {
  return (
    <>
      <Hero />
      <main id="main-content">
        <Problem />
        <Story />
        <HowItWorks />
        <Team />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
