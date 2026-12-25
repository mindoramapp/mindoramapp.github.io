import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { LandingPage } from "@/components/landing/LandingPage";
import { useAuth } from "@/store/auth";
import titleFont from "@fontsource/fraunces/files/fraunces-latin-600-normal.woff2?url";
import textFont from "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2?url";
import portrait from "@/assets/landing/estudante-visor.webp";

/** Asks for the opening's photo and letters while the page's code is still arriving. */
function preloadOpening() {
  for (const [href, as] of [
    [portrait, "image"],
    [titleFont, "font"],
    [textFont, "font"],
  ]) {
    if (document.head.querySelector(`link[rel="preload"][href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = as;
    link.href = href;
    if (as === "font") link.crossOrigin = "anonymous";
    document.head.append(link);
  }
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MindoraMap - Transforme pensamentos em conexoes inteligentes" },
      {
        name: "description",
        content:
          "MindoraMap e a plataforma moderna de mapas mentais inteligentes para organizar ideias, acelerar brainstorming e conectar conhecimento com clareza visual.",
      },
    ],
  }),
  loader: preloadOpening,
  component: Index,
});

// Signed-in visitors can see the landing page too; its CTAs switch to "Ir para o painel".
function Index() {
  const init = useAuth((state) => state.init);

  useEffect(() => {
    void init();
  }, [init]);

  return <LandingPage />;
}
