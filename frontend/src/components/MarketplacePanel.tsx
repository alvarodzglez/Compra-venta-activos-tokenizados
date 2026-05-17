import { useEffect, useState } from "react";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { CONTRACTS } from "../config/contracts";
import { fmtEurd, safeParseEurd, shortAddr, safeBigInt, digitsOnly, decimalOnly } from "../lib/format";
import { notifyError, notifySuccess } from "../lib/tx";
import { useOrders, type Order } from "../hooks/useOrders";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BorderBeamButton } from "@/components/ui/border-beam-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ArrowRightLeft, CheckCircle2, ShieldCheck, XCircle } from "lucide-react";

export function MarketplacePanel() {
  const { address } = useAccount();
  const { orders, refetch: refetchOrders, loading } = useOrders();

  const { writeContractAsync, isPending } = useWriteContract();
  const [hash, setHash] = useState<`0x${string}` | undefined>();
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const { isLoading: isMining, isSuccess } = useWaitForTransactionReceipt({ hash });

  const { data: cbdcAllowance, refetch: refetchAllowance } = useReadContract({
    ...CONTRACTS.cbdc,
    functionName: "allowance",
    args: address ? [address, CONTRACTS.market.address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const { data: assetsApproved, refetch: refetchAssetsApproved } = useReadContract({
    ...CONTRACTS.assets,
    functionName: "isApprovedForAll",
    args: address ? [address, CONTRACTS.market.address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const { data: cbdcBalance, refetch: refetchCbdcBalance } = useReadContract({
    ...CONTRACTS.cbdc,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  useEffect(() => {
    if (isSuccess) {
      notifySuccess("Transacción confirmada.");
      refetchOrders();
      refetchAllowance();
      refetchAssetsApproved();
      refetchCbdcBalance();
      setHash(undefined);
      setPendingAction(null);
    }
  }, [isSuccess, refetchOrders, refetchAllowance, refetchAssetsApproved, refetchCbdcBalance]);

  const [pAssetId, setPAssetId] = useState("");
  const [pAmount, setPAmount] = useState("");
  const [pPrice, setPPrice] = useState("");

  const pIdBig = safeBigInt(pAssetId);
  const pAmtBig = safeBigInt(pAmount);
  const pPriceBig = safeParseEurd(pPrice);

  const { data: pAssetBalance } = useReadContract({
    ...CONTRACTS.assets,
    functionName: "balanceOf",
    args: address && pIdBig !== undefined ? [address, pIdBig] : undefined,
    query: { enabled: !!address && pIdBig !== undefined, refetchInterval: 15_000 },
  });

  const myAssetBalance = (pAssetBalance as bigint | undefined) ?? 0n;
  const hasEnoughAsset =
    pAmtBig !== undefined && pAmtBig > 0n && myAssetBalance >= pAmtBig;

  async function onApproveAssets() {
    setPendingAction("approveAssets");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.assets,
        functionName: "setApprovalForAll",
        args: [CONTRACTS.market.address, true],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  async function onPlace(e: React.FormEvent) {
    e.preventDefault();
    if (pIdBig === undefined || pAmtBig === undefined || pPriceBig === undefined) {
      notifyError("Revisa los valores numéricos del formulario.");
      return;
    }
    if (myAssetBalance < pAmtBig) {
      return notifyError(`Saldo insuficiente del activo #${pAssetId}. Tienes ${myAssetBalance}, intentas vender ${pAmtBig}.`);
    }
    setPendingAction("place");
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.market,
        functionName: "placeOrder",
        args: [pIdBig, pAmtBig, pPriceBig],
      });
      setHash(h); setPAssetId(""); setPAmount(""); setPPrice("");
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  async function onApproveExact(o: Order, amount: bigint) {
    setPendingAction(`approve:${o.id.toString()}`);
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.cbdc,
        functionName: "approve",
        args: [CONTRACTS.market.address, amount],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  async function onExecute(o: Order, amount: bigint) {
    setPendingAction(`execute:${o.id.toString()}`);
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.market,
        functionName: "executeOrder",
        args: [o.id, amount],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  async function onCancel(o: Order) {
    setPendingAction(`cancel:${o.id.toString()}`);
    try {
      const h = await writeContractAsync({
        ...CONTRACTS.market,
        functionName: "cancelOrder",
        args: [o.id],
      });
      setHash(h);
    } catch (err) { setPendingAction(null); notifyError(err); }
  }

  const busy = isPending || isMining;
  const allowance = (cbdcAllowance as bigint | undefined) ?? 0n;
  const isApproved = Boolean(assetsApproved);
  const myEurd = (cbdcBalance as bigint | undefined) ?? 0n;

  const placeFormValid =
    pIdBig !== undefined &&
    pAmtBig !== undefined && pAmtBig > 0n &&
    pPriceBig !== undefined && pPriceBig > 0n &&
    hasEnoughAsset;

  return (
    <Card className="bg-transparent glass border-white/10">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-md bg-primary/15 text-primary flex items-center justify-center">
            <ArrowRightLeft className="size-4" />
          </div>
          <div>
            <CardTitle>Mercado Secundario (DvP)</CardTitle>
            <CardDescription>Compra-venta atómica de participaciones entre wallets, liquidada en EURD</CardDescription>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Contrato: <code className="px-1.5 py-0.5 rounded bg-muted text-foreground">{shortAddr(CONTRACTS.market.address)}</code>
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            ¿Has autorizado al marketplace a mover tus participaciones?
          </span>
          {isApproved ? (
            <Badge className="bg-success/15 text-success border-success/30" variant="outline">
              <CheckCircle2 className="size-3" /> Sí
            </Badge>
          ) : (
            <Badge variant="outline" className="bg-destructive/15 text-destructive border-destructive/30">
              <XCircle className="size-3" /> No
            </Badge>
          )}
        </div>

        <Separator />

        <form onSubmit={onPlace} className="space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Publicar una orden de venta</h3>
          </div>

          {!isApproved && (
            <Button type="button" variant="secondary" disabled={busy} onClick={onApproveAssets} className="w-full">
              {pendingAction === "approveAssets" ? "Procesando transacción…" : "Autorizar al marketplace"}
            </Button>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="p-id">ID del activo</Label>
              <Input id="p-id" inputMode="numeric" value={pAssetId} onChange={(e) => setPAssetId(digitsOnly(e.target.value))} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="p-amount">Cantidad</Label>
              <Input id="p-amount" inputMode="numeric" value={pAmount} onChange={(e) => setPAmount(digitsOnly(e.target.value))} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="p-price">Precio/unidad (EURD)</Label>
              <Input id="p-price" inputMode="decimal" value={pPrice} onChange={(e) => setPPrice(decimalOnly(e.target.value))} required />
            </div>
          </div>

          {pIdBig !== undefined && (
            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                Tu saldo del activo #{pAssetId}
              </span>
              <strong
                className={`tabular-nums ${pAmtBig !== undefined && pAmtBig > 0n && !hasEnoughAsset ? "text-destructive" : ""}`}
              >
                {myAssetBalance.toString()}
              </strong>
            </div>
          )}

          <BorderBeamButton
            type="submit"
            disabled={busy || !isApproved || !placeFormValid}
            borderBeamClassName="w-full"
            className="w-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
          >
            {pendingAction === "place" ? "Procesando transacción…" : "Publicar orden"}
          </BorderBeamButton>
        </form>

        <Separator />

        <div>
          <h3 className="text-sm font-semibold mb-2">Órdenes de venta abiertas</h3>
          {loading && <p className="text-sm text-muted-foreground">Cargando órdenes…</p>}
          {!loading && orders.length === 0 && (
            <p className="text-sm text-muted-foreground">No hay órdenes activas en este momento.</p>
          )}
          <ul className="space-y-2">
            {orders.map((o) => (
              <OrderRow
                key={o.id.toString()}
                order={o}
                myAddress={address}
                busy={busy}
                pendingAction={pendingAction}
                allowance={allowance}
                myEurd={myEurd}
                onApprove={onApproveExact}
                onExecute={onExecute}
                onCancel={onCancel}
              />
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function OrderRow({
  order, myAddress, busy, pendingAction, allowance, myEurd, onApprove, onExecute, onCancel,
}: {
  order: Order;
  myAddress?: `0x${string}`;
  busy: boolean;
  pendingAction: string | null;
  allowance: bigint;
  myEurd: bigint;
  onApprove: (o: Order, amount: bigint) => Promise<void>;
  onExecute: (o: Order, amount: bigint) => Promise<void>;
  onCancel: (o: Order) => Promise<void>;
}) {
  const idStr = order.id.toString();
  const isApprovingMe = pendingAction === `approve:${idStr}`;
  const isExecutingMe = pendingAction === `execute:${idStr}`;
  const isCancelingMe = pendingAction === `cancel:${idStr}`;
  const [buyAmount, setBuyAmount] = useState("");
  const isMine = myAddress && order.seller.toLowerCase() === myAddress.toLowerCase();

  const buyBig = safeBigInt(buyAmount) ?? 0n;
  const { data: q } = useReadContract({
    ...CONTRACTS.market,
    functionName: "quote",
    args: [order.id, buyBig],
    query: { enabled: buyBig > 0n },
  });

  const [gross, fee, total] = (q as readonly [bigint, bigint, bigint] | undefined) ?? [0n, 0n, 0n];
  const needsApproval = total > 0n && allowance < total;
  const hasEnoughEurd = total > 0n && myEurd >= total;
  const validAmount = buyBig > 0n && buyBig <= order.amount;

  return (
    <li className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="outline" className="font-mono">Orden #{order.id.toString()}</Badge>
        <Badge variant="secondary">activo {order.assetId.toString()}</Badge>
        <span className="tabular-nums">
          {order.amount.toString()} participaciones a{" "}
          <strong>{fmtEurd(order.pricePerUnit)} EURD</strong>
        </span>
        <span className="text-xs text-muted-foreground">
          vendedor <code className="px-1 rounded bg-muted">{shortAddr(order.seller)}</code>
        </span>
      </div>

      {isMine ? (
        <Button variant="destructive" disabled={busy} onClick={() => onCancel(order)} className="w-full">
          {isCancelingMe ? "Procesando transacción…" : "Cancelar mi orden"}
        </Button>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-col md:flex-row gap-2 md:items-end">
            <div className="flex-1 space-y-1">
              <Label htmlFor={`buy-${order.id}`}>Participaciones que quieres comprar</Label>
              <Input
                id={`buy-${order.id}`}
                inputMode="numeric"
                value={buyAmount}
                onChange={(e) => setBuyAmount(digitsOnly(e.target.value))}
              />
            </div>
          </div>
          {buyBig > 0n && (
            <div className="text-xs text-muted-foreground tabular-nums space-y-0.5">
              <div>
                importe {fmtEurd(gross)} EURD · comisión {fmtEurd(fee)} EURD · total a pagar{" "}
                <strong className={hasEnoughEurd ? "text-foreground" : "text-destructive"}>
                  {fmtEurd(total)} EURD
                </strong>
              </div>
              <div>
                tu saldo EURD:{" "}
                <strong className={hasEnoughEurd ? "text-foreground" : "text-destructive"}>
                  {fmtEurd(myEurd)}
                </strong>
              </div>
            </div>
          )}
          {needsApproval ? (
            <BorderBeamButton
              disabled={busy || !validAmount || !hasEnoughEurd}
              onClick={() => onApprove(order, total)}
              borderBeamClassName="w-full"
              className="w-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
            >
              {isApprovingMe ? "Procesando transacción…" : `Autorizar ${fmtEurd(total)} EURD`}
            </BorderBeamButton>
          ) : (
            <BorderBeamButton
              disabled={busy || !validAmount || !hasEnoughEurd}
              onClick={() => onExecute(order, buyBig)}
              borderBeamClassName="w-full"
              className="w-full transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] hover:brightness-110 hover:shadow-[0_0_30px_-4px_rgba(124,92,255,0.55)]"
            >
              {isExecutingMe ? "Procesando transacción…" : "Comprar participaciones"}
            </BorderBeamButton>
          )}
        </div>
      )}
    </li>
  );
}
