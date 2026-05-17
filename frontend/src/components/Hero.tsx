import {
  HeroHeatmapRoot,
  HeroHeatmapContainer,
  HeroHeatmapContent,
  HeroHeatmapHeading,
  HeroHeatmapDescription,
  HeroHeatmapBadges,
  HeroHeatmapVisual,
  HeroHeatmapMobileVisual,
  type HeroHeatmapTechItem,
} from "@/components/ui/hero-heatmap";
import type { SVGProps } from "react";

function EthereumIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 256 417" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path fill="currentColor" d="M127.961 0l-2.795 9.5v275.668l2.795 2.79 127.962-75.638z" opacity=".8" />
      <path fill="currentColor" d="M127.962 0L0 212.32l127.962 75.639V154.158z" />
      <path fill="currentColor" d="M127.961 312.187l-1.575 1.92v98.199l1.575 4.6L256 236.587z" opacity=".8" />
      <path fill="currentColor" d="M127.962 416.905v-104.72L0 236.585z" />
    </svg>
  );
}

function ChainIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

const techStack: HeroHeatmapTechItem[] = [
  { name: "Sepolia", icon: EthereumIcon },
  { name: "ERC-20", version: "EURD" },
  { name: "ERC-1155", version: "Assets" },
  { name: "DvP", icon: ChainIcon },
];

const heatmapColors = [
  "#0a0a24",
  "#2a1b6b",
  "#5b3df0",
  "#7c5cff",
  "#4dd2e8",
  "#22d3a8",
  "#c084fc",
];

export function Hero() {
  return (
    <HeroHeatmapRoot
      srTitle="Plataforma de Activos Tokenizados"
      title={<span>Activos tokenizados</span>}
      subtitle={<span className="text-primary">on-chain · DvP atómico</span>}
      description={
        <>
          Emite participaciones <span className="font-medium">ERC-1155</span>, paga en{" "}
          <span className="font-medium">EURD</span> y liquida operaciones secundarias con entrega contra pago.
        </>
      }
      showCta={false}
      techStack={techStack}
      desktopShaderProps={{
        image: "/asset-heatmap.svg",
        colors: heatmapColors,
        colorBack: "#00000000",
        speed: 0.9,
        scale: 0.7,
        innerGlow: 0.55,
        outerGlow: 0.55,
      }}
      mobileShaderProps={{
        image: "/asset-heatmap.svg",
        colors: heatmapColors,
        colorBack: "#00000000",
        speed: 0.8,
        scale: 0.75,
      }}
      className="relative isolate"
    >
      <HeroHeatmapContainer className="mx-auto w-full max-w-7xl px-6 md:px-10 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20">
        <HeroHeatmapContent>
          <HeroHeatmapHeading />
          <HeroHeatmapDescription />
          <div className="flex justify-center lg:justify-start">
            <HeroHeatmapBadges />
          </div>
        </HeroHeatmapContent>
        <HeroHeatmapVisual
          desktopClassName="!rounded-none mask-[radial-gradient(circle_at_center,black_42%,transparent_78%)] [-webkit-mask-image:radial-gradient(circle_at_center,black_42%,transparent_78%)]"
        />
      </HeroHeatmapContainer>
      <HeroHeatmapMobileVisual className="mask-[linear-gradient(to_bottom,black,black_55%,transparent_98%)] [-webkit-mask-image:linear-gradient(to_bottom,black,black_55%,transparent_98%)]" />
    </HeroHeatmapRoot>
  );
}
