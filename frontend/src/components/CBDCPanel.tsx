import { useEffect, useState } from "react";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { CONTRACTS } from "../config/contracts";
import { eurdToNumber, fmtEurdNumber, isValidAddress, safeParseEurd, shortAddr, decimalOnly } from "../lib/format";
import { notifyError, notifySuccess } from "../lib/tx";
import { useOwners } from "../hooks/useOwners";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BorderBeamButton } from "@/components/ui/border-beam-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Coins, Send, ShieldCheck } from "lucide-react";

export function CBDCPanel() {
  const { address } = useAccount();
  const { isCbdcOwner, cbdcOwner } = useOwners();

  const { data: balance, refetch: refetchBalance } = useReadContract({
    ...CONTRACTS.cbdc,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const { data: totalSupply } = useReadContract({
    ...CONTRACTS.cbdc,
    functionName: "totalSupply",
    query: { refetchInterval: 30_000 },
  });

  const { writeContractAsync, isPending } = useWriteContract();
  const [hash, setHash] = useState<`0x${string}` | undefined>();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const { isLoading: isMining, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      refetchBalance();
      notifySuccess("Transacción confirmada.");
      setHash(undefined);
      setPendingAction(null);
    }
  }, [isSuccess, refetchBalance]);

  const [tTo, setTTo] = useState("");
  const [tAmount, setTAmount] = useState("");
  async function onTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidAddress(tTo)) return notifyError("Dirección destino inválida.");
    const amt = safeParseEurd(tAmount);
    if (amt === undefined || amt === 0n) return notifyError("Cantidad inválida.");
    setPendingAction("transfer");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.cbdc,
        functionName: "transfer",
        args: [tTo as `0x${string}`, amt],
      });
      setHash(h); setTTo(""); setTAmount("");
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  const [mTo, setMTo] = useState("");
  const [mAmount, setMAmount] = useState("");
  async function onMint(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidAddress(mTo)) return notifyError("Dirección destino inválida.");
    const amt = safeParseEurd(mAmount);
    if (amt === undefined || amt === 0n) return notifyError("Cantidad inválida.");
    setPendingAction("mint");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.cbdc,
        functionName: "mint",
        args: [mTo as `0x${string}`, amt],
      });
      setHash(h); setMTo(""); setMAmount("");
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  const busy = isPending || isMining;
  const balanceNum = eurdToNumber(balance as bigint | undefined);
  const supplyNum = eurdToNumber(totalSupply as bigint | undefined);

  return (
    <Card className="bg-transparent glass border-white/10">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-md bg-primary/15 text-primary flex items-center justify-center">
              <Coins className="size-4" />
            </div>
            <div>
              <CardTitle>Nuestra CBDC - EURD</CardTitle>
              <CardDescription>Token de pago ERC-20 emitido por el banco central simulado</CardDescription>
            </div>
          </div>
          {isCbdcOwner && <Badge variant="secondary">Eres el emisor</Badge>}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Contrato: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(CONTRACTS.cbdc.address)}</code>{" "}
          · Emisor: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(cbdcOwner)}</code>
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">Tu saldo</div>
            <div className="text-lg font-semibold tabular-nums">
              <AnimatedNumber value={balanceNum} precision={2} format={fmtEurdNumber} /> EURD
            </div>
          </div>
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">Suministro total emitido</div>
            <div className="text-lg font-semibold tabular-nums">
              <AnimatedNumber value={supplyNum} precision={0} format={fmtEurdNumber} /> EURD
            </div>
          </div>
        </div>

        <Separator />

        <form onSubmit={onTransfer} className="space-y-3">
          <div className="flex items-center gap-2">
            <Send className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Transferir EURD a otra wallet</h3>
          </div>
          <div className="space-y-2">
            <Label htmlFor="t-to">Dirección de destino</Label>
            <Input id="t-to" placeholder="0x…" value={tTo} onChange={(e) => setTTo(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="t-amount">Cantidad a enviar (EURD)</Label>
            <Input id="t-amount" inputMode="decimal" placeholder="100" value={tAmount} onChange={(e) => setTAmount(decimalOnly(e.target.value))} required />
          </div>
          <BorderBeamButton
            type="submit"
            disabled={busy || !tTo || !tAmount}
            borderBeamClassName="w-full"
            className="w-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
          >
            {pendingAction === "transfer" ? "Procesando transacción…" : "Transferir EURD"}
          </BorderBeamButton>
        </form>

        {isCbdcOwner && (
          <>
            <Separator />
            <form onSubmit={onMint} className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-warning" />
                <h3 className="text-sm font-semibold">Emitir EURD (solo emisor)</h3>
              </div>
              <div className="space-y-2">
                <Label htmlFor="m-to">Wallet destinataria</Label>
                <Input id="m-to" placeholder="0x…" value={mTo} onChange={(e) => setMTo(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="m-amount">Cantidad a emitir (EURD)</Label>
                <Input id="m-amount" inputMode="decimal" placeholder="10000" value={mAmount} onChange={(e) => setMAmount(decimalOnly(e.target.value))} required />
              </div>
              <Button type="submit" disabled={busy || !mTo || !mAmount} className="w-full">
                {pendingAction === "mint" ? "Procesando transacción…" : "Emitir EURD"}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
