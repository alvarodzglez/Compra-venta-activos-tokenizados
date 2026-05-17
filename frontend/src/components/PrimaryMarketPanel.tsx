import { useEffect, useMemo, useState } from "react";
import { useAccount, useReadContract, useReadContracts, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { CONTRACTS } from "../config/contracts";
import { fmtEurd, shortAddr, safeBigInt, safeParseEurd, digitsOnly, decimalOnly } from "../lib/format";
import { notifyError, notifySuccess } from "../lib/tx";
import { useRegisteredAssets } from "../hooks/useRegisteredAssets";
import { useOwners } from "../hooks/useOwners";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BorderBeamButton } from "@/components/ui/border-beam-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Store, CheckCircle2, XCircle, Tag } from "lucide-react";

export function PrimaryMarketPanel() {
  const { address } = useAccount();
  const { assets } = useRegisteredAssets();
  const { isIssuerOwner, issuerOwner } = useOwners();

  const [assetId, setAssetId] = useState("");
  const [amount, setAmount] = useState("");

  const idBig = safeBigInt(assetId);
  const amountBig = safeBigInt(amount);

  const { data: priceAndListed, refetch: refetchPriceAndListed } = useReadContracts({
    contracts: idBig !== undefined
      ? [
          { ...CONTRACTS.issuer, functionName: "pricePerUnit", args: [idBig] },
          { ...CONTRACTS.issuer, functionName: "listed", args: [idBig] },
          { ...CONTRACTS.assets, functionName: "balanceOf", args: [CONTRACTS.issuer.address, idBig] },
        ]
      : [],
    query: { enabled: idBig !== undefined, refetchInterval: 15_000 },
  });

  const price = priceAndListed?.[0]?.result as bigint | undefined;
  const listed = priceAndListed?.[1]?.result as boolean | undefined;
  const inventory = priceAndListed?.[2]?.result as bigint | undefined;

  const totalCost = useMemo(() => {
    if (price === undefined || amountBig === undefined) return undefined;
    return price * amountBig;
  }, [price, amountBig]);

  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    ...CONTRACTS.cbdc,
    functionName: "allowance",
    args: address ? [address, CONTRACTS.issuer.address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const { data: cbdcBalance, refetch: refetchCbdcBalance } = useReadContract({
    ...CONTRACTS.cbdc,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const myEurd = (cbdcBalance as bigint | undefined) ?? 0n;
  const hasEnoughEurd = totalCost !== undefined && myEurd >= totalCost;
  const hasEnoughInventory =
    inventory !== undefined && amountBig !== undefined && inventory >= amountBig;

  const { writeContractAsync, isPending } = useWriteContract();
  const [hash, setHash] = useState<`0x${string}` | undefined>();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const { isLoading: isMining, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      notifySuccess("Transacción confirmada.");
      refetchAllowance();
      refetchPriceAndListed();
      refetchCbdcBalance();
      setHash(undefined);
      setPendingAction(null);
    }
  }, [isSuccess, refetchAllowance, refetchPriceAndListed, refetchCbdcBalance]);

  const needsApproval =
    totalCost !== undefined &&
    ((allowance as bigint | undefined) ?? 0n) < totalCost;

  async function onApprove() {
    if (totalCost === undefined) return;
    if (!hasEnoughEurd) {
      return notifyError(`Saldo EURD insuficiente. Necesitas ${fmtEurd(totalCost)} EURD, tienes ${fmtEurd(myEurd)}.`);
    }
    if (!hasEnoughInventory) {
      return notifyError("Inventario insuficiente en el emisor para esa cantidad.");
    }
    setPendingAction("approve");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.cbdc,
        functionName: "approve",
        args: [CONTRACTS.issuer.address, totalCost],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  async function onBuy(e: React.FormEvent) {
    e.preventDefault();
    if (idBig === undefined || amountBig === undefined) return;
    if (!hasEnoughEurd) {
      return notifyError(`Saldo EURD insuficiente. Necesitas ${fmtEurd(totalCost)} EURD, tienes ${fmtEurd(myEurd)}.`);
    }
    if (!hasEnoughInventory) {
      return notifyError("Inventario insuficiente en el emisor para esa cantidad.");
    }
    setPendingAction("buy");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.issuer,
        functionName: "buy",
        args: [idBig, amountBig],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  // --- Admin listing (solo owner del Issuer) ---
  const [lId, setLId] = useState("");
  const [lPrice, setLPrice] = useState("");
  const lIdBig = safeBigInt(lId);
  const lPriceBig = safeParseEurd(lPrice);
  const lIdRegistered =
    lIdBig !== undefined && assets.some((a) => a.id === lIdBig);
  const listFormValid =
    lIdBig !== undefined &&
    lIdRegistered &&
    lPriceBig !== undefined && lPriceBig > 0n;

  const { data: adminListed } = useReadContract({
    ...CONTRACTS.issuer,
    functionName: "listed",
    args: lIdBig !== undefined ? [lIdBig] : undefined,
    query: { enabled: lIdBig !== undefined, refetchInterval: 15_000 },
  });

  async function onListOrUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (lIdBig !== undefined && !lIdRegistered) {
      return notifyError("El activo no está registrado en FinancialAssets.");
    }
    if (!listFormValid) return notifyError("Revisa el ID y el precio.");
    const isUpdate = Boolean(adminListed);
    setPendingAction(isUpdate ? "updatePrice" : "listAsset");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.issuer,
        functionName: isUpdate ? "updatePrice" : "listAsset",
        args: [lIdBig!, lPriceBig!],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  async function onDelist() {
    if (lIdBig === undefined) return notifyError("ID inválido.");
    setPendingAction("delist");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.issuer,
        functionName: "delistAsset",
        args: [lIdBig],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  const busy = isPending || isMining;

  return (
    <Card className="bg-transparent glass border-white/10">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-md bg-primary/15 text-primary flex items-center justify-center">
              <Store className="size-4" />
            </div>
            <div>
              <CardTitle>Emisión inicial - Mercado Primario</CardTitle>
              <CardDescription>Compra participaciones directamente al emisor pagando en EURD</CardDescription>
            </div>
          </div>
          {isIssuerOwner && <Badge variant="secondary">Eres el emisor</Badge>}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Contrato: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(CONTRACTS.issuer.address)}</code>
          {" "}· Emisor: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(issuerOwner)}</code>
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={onBuy} className="space-y-3">
          <div className="space-y-2">
            <Label>Activo que deseas comprar</Label>
            <Select value={assetId} onValueChange={setAssetId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Selecciona un activo del catálogo" />
              </SelectTrigger>
              <SelectContent>
                {assets.map((a) => (
                  <SelectItem key={a.id.toString()} value={a.id.toString()}>
                    #{a.id.toString()} · {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder="O introduce el identificador del activo manualmente"
              inputMode="numeric"
              value={assetId}
              onChange={(e) => setAssetId(digitsOnly(e.target.value))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="pm-amount">Número de participaciones a comprar</Label>
            <Input
              id="pm-amount"
              inputMode="numeric"
              placeholder="100"
              value={amount}
              onChange={(e) => setAmount(digitsOnly(e.target.value))}
              required
            />
          </div>

          {idBig !== undefined && (
            <>
              <Separator />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                <Row label="¿Activo disponible para la venta?">
                  {listed ? (
                    <Badge className="bg-success/15 text-success border-success/30" variant="outline">
                      <CheckCircle2 className="size-3" /> Sí
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-destructive/15 text-destructive border-destructive/30">
                      <XCircle className="size-3" /> No
                    </Badge>
                  )}
                </Row>
                <Row label="Precio por participación">
                  <strong className="tabular-nums">{fmtEurd(price)} EURD</strong>
                </Row>
                <Row label="Inventario disponible en el emisor">
                  <strong className="tabular-nums">{inventory?.toString() ?? "—"}</strong>
                </Row>
                <Row label="Coste total de la compra">
                  <strong className={`tabular-nums ${totalCost !== undefined && !hasEnoughEurd ? "text-destructive" : ""}`}>
                    {fmtEurd(totalCost)} EURD
                  </strong>
                </Row>
                <Row label="Tu saldo EURD">
                  <strong className={`tabular-nums ${totalCost !== undefined && !hasEnoughEurd ? "text-destructive" : ""}`}>
                    {fmtEurd(myEurd)} EURD
                  </strong>
                </Row>
                {(() => {
                  const a = allowance as bigint | undefined;
                  const isInfinite = a !== undefined && a >= (1n << 200n);
                  if (isInfinite) return null;
                  return (
                    <Row label="EURD ya autorizados para pago">
                      <strong className="tabular-nums">{fmtEurd(a)} EURD</strong>
                    </Row>
                  );
                })()}
              </div>
            </>
          )}

          {needsApproval ? (
            <BorderBeamButton
              type="button"
              disabled={busy || !hasEnoughEurd || !hasEnoughInventory || !listed || !amountBig}
              onClick={onApprove}
              borderBeamClassName="w-full"
              className="w-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
            >
              {pendingAction === "approve" ? "Procesando transacción…" : "Autorizar pago en EURD"}
            </BorderBeamButton>
          ) : (
            <BorderBeamButton
              type="submit"
              disabled={busy || !listed || !amountBig || !hasEnoughEurd || !hasEnoughInventory}
              borderBeamClassName="w-full"
              className="w-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
            >
              {pendingAction === "buy" ? "Procesando transacción…" : "Comprar participaciones"}
            </BorderBeamButton>
          )}
        </form>

        {isIssuerOwner && (
          <>
            <Separator className="my-4" />
            <form onSubmit={onListOrUpdate} className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-3">
              <div className="flex items-center gap-2">
                <Tag className="size-4 text-warning" />
                <h3 className="text-sm font-semibold">Gestión del listado (solo emisor)</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="l-id">ID activo</Label>
                  <Input
                    id="l-id"
                    inputMode="numeric"
                    placeholder="1"
                    value={lId}
                    onChange={(e) => setLId(digitsOnly(e.target.value))}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="l-price">Precio por unidad (EURD)</Label>
                  <Input
                    id="l-price"
                    inputMode="decimal"
                    placeholder="10"
                    value={lPrice}
                    onChange={(e) => setLPrice(decimalOnly(e.target.value))}
                    required
                  />
                </div>
              </div>
              {lIdBig !== undefined && (
                <p className="text-xs text-muted-foreground">
                  Estado actual del activo #{lId}:{" "}
                  {adminListed ? (
                    <span className="text-success">listado</span>
                  ) : (
                    <span className="text-destructive">no listado</span>
                  )}
                  {" · "}
                  {lIdRegistered ? (
                    <span className="text-success">registrado</span>
                  ) : (
                    <span className="text-destructive">no registrado en FinancialAssets</span>
                  )}
                </p>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Button type="submit" disabled={busy || !listFormValid} className="w-full">
                  {pendingAction === "listAsset" || pendingAction === "updatePrice"
                    ? "Procesando transacción…"
                    : adminListed
                      ? "Actualizar precio"
                      : "Listar activo"}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy || lIdBig === undefined || !adminListed}
                  onClick={onDelist}
                  className="w-full"
                >
                  {pendingAction === "delist" ? "Procesando transacción…" : "Retirar de venta"}
                </Button>
              </div>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}
