import { useEffect, useState } from "react";
import { usePublicClient } from "wagmi";
import { CONTRACTS } from "../config/contracts";
import { parseAbiItem, type PublicClient } from "viem";

export interface RegisteredAsset {
  id: bigint;
  name: string;
  isin: string;
}

const REGISTERED_EVENT = parseAbiItem(
  "event AssetRegistered(uint256 indexed id, string name, string isin)",
);

const CHUNK = 9_000n;
const MAX_LOOKBACK = 200_000n;
const PROBE_IDS: bigint[] = [1n, 2n, 3n, 4n, 5n];

async function fetchByLogs(
  client: PublicClient,
): Promise<Map<string, RegisteredAsset>> {
  const seen = new Map<string, RegisteredAsset>();
  const latest = await client.getBlockNumber();
  const minBlock = latest > MAX_LOOKBACK ? latest - MAX_LOOKBACK : 0n;

  let to = latest;
  while (to > minBlock) {
    const from = to > CHUNK ? to - CHUNK : 0n;
    try {
      const logs = await client.getLogs({
        address: CONTRACTS.assets.address,
        event: REGISTERED_EVENT,
        fromBlock: from < minBlock ? minBlock : from,
        toBlock: to,
      });
      for (const log of logs) {
        const id = log.args.id!;
        seen.set(id.toString(), {
          id,
          name: log.args.name ?? "",
          isin: log.args.isin ?? "",
        });
      }
    } catch {
      // chunk failed, continue
    }
    if (from === 0n) break;
    to = from - 1n;
  }
  return seen;
}

async function fetchByProbe(
  client: PublicClient,
  ids: bigint[],
): Promise<Map<string, RegisteredAsset>> {
  const seen = new Map<string, RegisteredAsset>();
  const probes = await Promise.all(
    ids.map(async (id) => {
      try {
        const reg = (await client.readContract({
          ...CONTRACTS.assets,
          functionName: "isRegistered",
          args: [id],
        })) as boolean;
        if (!reg) return null;
        const info = (await client.readContract({
          ...CONTRACTS.assets,
          functionName: "getAsset",
          args: [id],
        })) as { name: string; isin: string };
        return { id, name: info.name, isin: info.isin } satisfies RegisteredAsset;
      } catch {
        return null;
      }
    }),
  );
  for (const p of probes) if (p) seen.set(p.id.toString(), p);
  return seen;
}

export function useRegisteredAssets(): {
  assets: RegisteredAsset[];
  refetch: () => Promise<void>;
  loading: boolean;
} {
  const client = usePublicClient();
  const [assets, setAssets] = useState<RegisteredAsset[]>([]);
  const [loading, setLoading] = useState(false);

  async function fetchAll() {
    if (!client) return;
    setLoading(true);
    try {
      const fromLogs = await fetchByLogs(client);
      const fromProbe = await fetchByProbe(client, PROBE_IDS);
      const merged = new Map(fromLogs);
      for (const [k, v] of fromProbe) if (!merged.has(k)) merged.set(k, v);
      setAssets([...merged.values()].sort((a, b) => Number(a.id - b.id)));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  return { assets, refetch: fetchAll, loading };
}
