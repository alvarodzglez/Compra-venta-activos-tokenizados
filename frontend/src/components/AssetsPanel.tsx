import { useEffect, useState } from "react";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { CONTRACTS } from "../config/contracts";
import { isValidAddress, shortAddr, safeBigInt, digitsOnly } from "../lib/format";
import { notifyError, notifySuccess } from "../lib/tx";
import { useOwners } from "../hooks/useOwners";
import { useRegisteredAssets } from "../hooks/useRegisteredAssets";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Briefcase, ShieldCheck, Layers, PlusCircle, Wallet } from "lucide-react";

export function AssetsPanel() {
  const { address } = useAccount();
  const { isAssetsOwner, assetsOwner } = useOwners();
  const { assets, refetch: refetchAssets, loading } = useRegisteredAssets();

  const { writeContractAsync, isPending } = useWriteContract();
  const [hash, setHash] = useState<`0x${string}` | undefined>();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const { isLoading: isMining, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      notifySuccess("Transacción confirmada.");
      refetchAssets();
      setHash(undefined);
      setPendingAction(null);
    }
  }, [isSuccess, refetchAssets]);

  const [selectedId, setSelectedId] = useState<string>("");
  const selectedBig = safeBigInt(selectedId);

  const { data: myAssetBalance } = useReadContract({
    ...CONTRACTS.assets,
    functionName: "balanceOf",
    args: address && selectedBig !== undefined ? [address, selectedBig] : undefined,
    query: { enabled: !!address && selectedBig !== undefined, refetchInterval: 15_000 },
  });

  const assetIds = assets.map((a) => a.id);
  const { data: myBalances } = useReadContract({
    ...CONTRACTS.assets,
    functionName: "balanceOfBatch",
    args: address && assetIds.length > 0
      ? [assetIds.map(() => address), assetIds]
      : undefined,
    query: { enabled: !!address && assetIds.length > 0, refetchInterval: 15_000 },
  });

  const myHoldings = (myBalances as readonly bigint[] | undefined)
    ?.map((bal, i) => ({ asset: assets[i], balance: bal }))
    .filter((h) => h.balance > 0n) ?? [];

  const ISIN_REGEX = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
  const MAX_MINT_AMOUNT = 1_000_000_000_000_000n; // 1e15 unidades — cap UI anti fat-finger

  const [rId, setRId] = useState("");
  const [rName, setRName] = useState("");
  const [rIsin, setRIsin] = useState("");

  const rIdBig = safeBigInt(rId);
  const rNameTrim = rName.trim();
  const rIsinUp = rIsin.toUpperCase();
  const rIdDup = rIdBig !== undefined && assets.some((a) => a.id === rIdBig);
  const rIsinDup =
    rIsinUp.length > 0 && assets.some((a) => a.isin.toUpperCase() === rIsinUp);
  const rIdValid = rIdBig !== undefined && rIdBig > 0n && !rIdDup;
  const rNameValid = rNameTrim.length >= 2;
  const rIsinValid = ISIN_REGEX.test(rIsinUp) && !rIsinDup;
  const registerValid = rIdValid && rNameValid && rIsinValid;

  async function onRegister(e: React.FormEvent) {
    e.preventDefault();
    if (rIdBig === undefined || rIdBig <= 0n) return notifyError("ID inválido (debe ser > 0).");
    if (rIdDup) return notifyError(`Ya existe un activo con ID ${rIdBig.toString()}.`);
    if (!rNameValid) return notifyError("Nombre inválido (mínimo 2 caracteres).");
    if (!ISIN_REGEX.test(rIsinUp)) return notifyError("ISIN inválido. Formato ISO 6166: 2 letras + 9 alfanuméricos + 1 dígito.");
    if (rIsinDup) return notifyError(`Ya existe un activo con ISIN ${rIsinUp}.`);
    setPendingAction("register");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.assets,
        functionName: "registerAsset",
        args: [rIdBig, rNameTrim, rIsinUp],
      });
      setHash(h); setRId(""); setRName(""); setRIsin("");
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  const [mId, setMId] = useState("");
  const [mTo, setMTo] = useState("");
  const [mAmount, setMAmount] = useState("");

  const mIdBig = safeBigInt(mId);
  const mAmtBig = safeBigInt(mAmount);
  const mIdRegistered = mIdBig !== undefined && assets.some((a) => a.id === mIdBig);
  const mToValid = isValidAddress(mTo);
  const mAmtValid =
    mAmtBig !== undefined && mAmtBig > 0n && mAmtBig <= MAX_MINT_AMOUNT;
  const mintValid = mIdRegistered && mToValid && mAmtValid;

  async function onMint(e: React.FormEvent) {
    e.preventDefault();
    if (mIdBig === undefined) return notifyError("ID inválido.");
    if (!mIdRegistered) return notifyError(`El activo con ID ${mIdBig.toString()} no está registrado.`);
    if (!mToValid) return notifyError("Dirección destino inválida.");
    if (mAmtBig === undefined || mAmtBig === 0n) return notifyError("Cantidad inválida.");
    if (mAmtBig > MAX_MINT_AMOUNT) {
      return notifyError(
        `Cantidad demasiado grande. Máximo permitido: ${MAX_MINT_AMOUNT.toString()} unidades.`,
      );
    }
    setPendingAction("mint");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.assets,
        functionName: "mint",
        args: [mTo as `0x${string}`, mIdBig, mAmtBig],
      });
      setHash(h); setMId(""); setMTo(""); setMAmount("");
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  const busy = isPending || isMining;

  return (
    <Card className="bg-transparent glass border-white/10">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-md bg-primary/15 text-primary flex items-center justify-center">
              <Briefcase className="size-4" />
            </div>
            <div>
              <CardTitle>Activos tokenizados (ERC-1155)</CardTitle>
              <CardDescription>Catálogo de participaciones emitidas on-chain</CardDescription>
            </div>
          </div>
          {isAssetsOwner && <Badge variant="secondary">Eres el emisor</Badge>}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Contrato: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(CONTRACTS.assets.address)}</code>{" "}
          · Emisor: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(assetsOwner)}</code>
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {address && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-primary" />
              <h3 className="text-sm font-semibold">Sus posiciones</h3>
              <Badge variant="outline" className="ml-auto font-mono">{myHoldings.length}</Badge>
            </div>
            {myHoldings.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No posees participaciones de ningún activo todavía.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {myHoldings.map((h) => (
                  <li
                    key={h.asset.id.toString()}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge variant="outline" className="font-mono shrink-0">
                        #{h.asset.id.toString()}
                      </Badge>
                      <span className="truncate">{h.asset.name}</span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {h.asset.isin}
                      </span>
                    </div>
                    <strong className="tabular-nums shrink-0">
                      {h.balance.toString()}
                    </strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Separator />

        <div className="flex items-center gap-2">
          <Layers className="size-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Catálogo de activos</h3>
        </div>

        {loading && <p className="text-sm text-muted-foreground">Cargando catálogo…</p>}
        {!loading && assets.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No se han detectado activos (puede deberse a límites del RPC o a que aún no se ha registrado ninguno).
          </p>
        )}

        <ul className="space-y-2">
          {assets.map((a) => {
            const isSel = selectedId === a.id.toString();
            return (
              <li
                key={a.id.toString()}
                onClick={() => setSelectedId(a.id.toString())}
                className={cn(
                  "rounded-lg border bg-muted/30 px-3 py-2 cursor-pointer transition-colors hover:bg-muted/60",
                  isSel && "border-primary bg-primary/10",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">#{a.id.toString()}</Badge>
                    <span className="text-sm font-medium">{a.name}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">ISIN: {a.isin}</span>
                </div>
              </li>
            );
          })}
        </ul>

        {selectedBig !== undefined && (
          <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Participaciones que posees del activo #{selectedId}
            </span>
            <strong className="tabular-nums">
              {(myAssetBalance as bigint | undefined)?.toString() ?? "—"}
            </strong>
          </div>
        )}

        {isAssetsOwner && (
          <>
            <Separator />
            <form onSubmit={onRegister} className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-3">
              <div className="flex items-center gap-2">
                <PlusCircle className="size-4 text-warning" />
                <h3 className="text-sm font-semibold">Registrar nuevo activo (solo emisor)</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="r-id">ID</Label>
                  <Input id="r-id" inputMode="numeric" placeholder="1" value={rId} onChange={(e) => setRId(digitsOnly(e.target.value))} required />
                  {rId && !rIdValid && (
                    <p className="text-xs text-destructive">
                      {rIdDup ? `ID ${rIdBig?.toString()} ya registrado.` : "ID debe ser > 0."}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="r-name">Nombre</Label>
                  <Input id="r-name" placeholder="Bono 2030" value={rName} onChange={(e) => setRName(e.target.value)} required />
                  {rName && !rNameValid && (
                    <p className="text-xs text-destructive">Mínimo 2 caracteres.</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="r-isin">ISIN</Label>
                  <Input
                    id="r-isin"
                    placeholder="ES0000000000"
                    value={rIsin}
                    onChange={(e) => setRIsin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))}
                    maxLength={12}
                    required
                  />
                  {rIsin && !rIsinValid && (
                    <p className="text-xs text-destructive">
                      {rIsinDup
                        ? `ISIN ${rIsinUp} ya registrado.`
                        : "Formato ISO 6166: 2 letras + 9 alfanum. + 1 dígito (12 chars)."}
                    </p>
                  )}
                </div>
              </div>
              <Button type="submit" disabled={busy || !registerValid} className="w-full">
                {pendingAction === "register" ? "Procesando transacción…" : "Registrar activo"}
              </Button>
            </form>

            <form onSubmit={onMint} className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-warning" />
                <h3 className="text-sm font-semibold">Emitir participaciones (solo emisor)</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="m-id">ID activo</Label>
                  <Input id="m-id" inputMode="numeric" value={mId} onChange={(e) => setMId(digitsOnly(e.target.value))} required />
                  {mId && !mIdRegistered && (
                    <p className="text-xs text-destructive">
                      Activo no registrado. Regístralo primero arriba.
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ma-to">Destino</Label>
                  <Input id="ma-to" placeholder="0x…" value={mTo} onChange={(e) => setMTo(e.target.value)} required />
                  {mTo && !mToValid && (
                    <p className="text-xs text-destructive">Dirección inválida.</p>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ma-amount">Cantidad</Label>
                  <Input id="ma-amount" inputMode="numeric" value={mAmount} onChange={(e) => setMAmount(digitsOnly(e.target.value))} required />
                  {mAmount && !mAmtValid && (
                    <p className="text-xs text-destructive">
                      {mAmtBig !== undefined && mAmtBig > MAX_MINT_AMOUNT
                        ? `Máx ${MAX_MINT_AMOUNT.toString()} unidades.`
                        : "Cantidad debe ser > 0."}
                    </p>
                  )}
                </div>
              </div>
              <Button type="submit" disabled={busy || !mintValid} className="w-full">
                {pendingAction === "mint" ? "Procesando transacción…" : "Emitir participaciones"}
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
