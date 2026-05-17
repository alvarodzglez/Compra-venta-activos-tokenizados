import { Header } from "./components/Header";
import { NetworkGuard } from "./components/NetworkGuard";
import { CBDCPanel } from "./components/CBDCPanel";
import { AssetsPanel } from "./components/AssetsPanel";
import { PrimaryMarketPanel } from "./components/PrimaryMarketPanel";
import { MarketplacePanel } from "./components/MarketplacePanel";
import { ParticlesBackground } from "./components/ParticlesBackground";
import { Hero } from "./components/Hero";

export default function App() {
  return (
    <div className="relative min-h-screen flex flex-col text-foreground">
      <ParticlesBackground />
      <Header />
      <Hero />
      <main className="flex-1 w-full">
        <div className="mx-auto w-full max-w-7xl px-6 py-6 md:px-10 md:py-8">
          <NetworkGuard>
            <div className="grid gap-5 grid-cols-1 xl:grid-cols-2">
              <CBDCPanel />
              <AssetsPanel />
              <PrimaryMarketPanel />
              <MarketplacePanel />
            </div>
          </NetworkGuard>
        </div>
      </main>
      <footer className="border-t border-white/10 glass-soft">
        <div className="mx-auto w-full max-w-7xl px-6 md:px-10 py-4 text-center text-sm text-muted-foreground">
          Caso Práctico - Parte 2 · Activos Tokenizados · Deployado en Sepolia
        </div>
      </footer>
    </div>
  );
}
