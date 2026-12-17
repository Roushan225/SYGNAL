import Hero from "@/components/Hero";
import Story from "@/components/Story";
import Incidents from "@/components/Incidents";
import SkipDemo from "@/components/SkipDemo";
import PhoneSection from "@/components/PhoneSection";
import Team from "@/components/Team";
import Contact from "@/components/Contact";
import Footer from "@/components/Footer";

export default function Page() {
  return (
    <>
      <Hero />
      <main id="main-content">
        <Incidents part="strip" />
        <Incidents part="reveal" />
        <Story />
        <SkipDemo />
        <Incidents part="build" />
        <PhoneSection />
        <Incidents part="stats" />
        <Team />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
