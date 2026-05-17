import { useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { CONTRACTS } from "../config/contracts";
import { parseAbiItem, type PublicClient } from "viem";

export interface Order {
  id: bigint;
  seller: `0x${string}`;
  assetId: bigint;
  amount: bigint;
  pricePerUnit: bigint;
  active: boolean;
}

const ORDER_PLACED = parseAbiItem(
  "event OrderPlaced(uint256 indexed orderId, address indexed seller, uint256 indexed assetId, uint256 amount, uint256 pricePerUnit)",
);

const CHUNK = 9_000n;
const MAX_LOOKBACK = 200_000n;
const MAX_PROBE_ID = 50n;

async function idsFromLogs(client: PublicClient): Promise<Set<string>> {
  const ids = new Set<string>();
  const latest = await client.getBlockNumber();
  const minBlock = latest > MAX_LOOKBACK ? latest - MAX_LOOKBACK : 0n;

  let to = latest;
  while (to > minBlock) {
    const from = to > CHUNK ? to - CHUNK : 0n;
    try {
      const logs = await client.getLogs({
        address: CONTRACTS.market.address,
        event: ORDER_PLACED,
        fromBlock: from < minBlock ? minBlock : from,
        toBlock: to,
      });
      for (const l of logs) ids.add(l.args.orderId!.toString());
    } catch {
      // chunk failed
    }
    if (from === 0n) break;
    to = from - 1n;
  }
  return ids;
}

async function idsFromNextOrderId(client: PublicClient): Promise<string[]> {
  try {
    const next = (await client.readContract({
      ...CONTRACTS.market,
      functionName: "nextOrderId",
    })) as bigint;
    const cap = next > MAX_PROBE_ID ? MAX_PROBE_ID : next - 1n;
    const out: string[] = [];
    for (let i = 1n; i <= cap; i++) out.push(i.toString());
    return out;
  } catch {
    return [];
  }
}

export function useOrders(): {
  orders: Order[];
  refetch: () => Promise<void>;
  loading: boolean;
} {
  const client = usePublicClient();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  async function fetchAll() {
    if (!client) return;
    setLoading(true);
    try {
      const fromLogs = await idsFromLogs(client);
      const fromCounter = await idsFromNextOrderId(client);
      const ids = new Set<string>([...fromLogs, ...fromCounter]);

      const live = await Promise.all(
        [...ids].map(async (idStr) => {
          const id = BigInt(idStr);
          try {
            const o = (await client.readContract({
              ...CONTRACTS.market,
              functionName: "getOrder",
              args: [id],
            })) as {
              seller: `0x${string}`;
              assetId: bigint;
              amount: bigint;
              pricePerUnit: bigint;
              active: boolean;
            };
            return { id, ...o } satisfies Order;
          } catch {
            return null;
          }
        }),
      );

      setOrders(
        live
          .filter((o): o is Order => !!o && o.active)
          .sort((a, b) => Number(a.id - b.id)),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  return { orders, refetch: fetchAll, loading };
}
