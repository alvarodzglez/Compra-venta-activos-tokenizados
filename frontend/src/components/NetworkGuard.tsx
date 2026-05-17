import { useAccount, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { SEPOLIA_CHAIN_ID } from "../config/contracts";
import { Card, CardContent } from "@/components/ui/card";
import { BorderBeamButton } from "@/components/ui/border-beam-button";
import { AlertTriangle, Wallet } from "lucide-react";

export function NetworkGuard({ children }: { children: React.ReactNode }) {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (!isConnected) {
    return (
      <Card className="bg-transparent glass border-warning/40">
        <CardContent className="flex items-center gap-3 py-6">
          <Wallet className="size-5 text-warning" />
          <p className="text-sm">Conecta tu wallet para empezar a usar la plataforma.</p>
        </CardContent>
      </Card>
    );
  }

  if (chainId !== SEPOLIA_CHAIN_ID) {
    return (
      <Card className="bg-transparent glass border-warning/40">
        <CardContent className="flex flex-col md:flex-row md:items-center gap-4 py-6">
          <div className="flex items-center gap-3 flex-1">
            <AlertTriangle className="size-5 text-warning" />
            <p className="text-sm">
              Estás en una red incorrecta (chainId {chainId}). Cambia a{" "}
              <strong className="font-semibold">Sepolia</strong> para continuar.
            </p>
          </div>
          <BorderBeamButton
            disabled={isPending}
            onClick={() => switchChain({ chainId: sepolia.id })}
            className="transition-all duration-200 hover:scale-[1.03] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
          >
            {isPending ? "Cambiando de red…" : "Cambiar a Sepolia"}
          </BorderBeamButton>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
