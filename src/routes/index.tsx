import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { CustomCursor } from "@/components/CustomCursor";
import { Preloader } from "@/components/Preloader";
import { Hero } from "@/components/Hero";
import { HowItWorks } from "@/components/HowItWorks";
import { ChooseCause } from "@/components/ChooseCause";
import { SecurityControl } from "@/components/SecurityControl";
import { SocialProof } from "@/components/SocialProof";
import { Faq } from "@/components/Faq";
import { FinalCta } from "@/components/FinalCta";
import { SubmitBand } from "@/components/SubmitBand";
import { SubmitCharityModal } from "@/components/SubmitCharityModal";
import { Toaster } from "@/components/ui/sonner";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dotis | Support Verified Charities Worldwide" },
      {
        name: "description",
        content:
          "Free forever: support a verified charity of your choice worldwide without spending one cent. Turn Dotis off in one tap.",
      },
      { property: "og:title", content: "Dotis | Support Verified Charities Worldwide" },
      {
        property: "og:description",
        content: "Support verified charities and projects worldwide without spending one cent.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "/" }],
  }),
  component: Index,
});

function Index() {
  useEffect(() => {
    const hash = window.location.hash.slice(1).toLowerCase();
    const destination =
      hash === "dashboard" || hash === "signup" ? "/dashboard" : hash === "admin" ? "/admin" : null;
    if (destination) window.location.replace(destination);
  }, []);

  return (
    <main>
      <Preloader />
      <CustomCursor />
      <Hero />
      <HowItWorks />
      <ChooseCause />
      <SecurityControl />
      <SocialProof />
      <SubmitBand />
      <Faq />
      <FinalCta />
      <SubmitCharityModal />
      <Toaster position="top-center" />
    </main>
  );
}
