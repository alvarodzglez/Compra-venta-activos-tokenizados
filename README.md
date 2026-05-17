# Plataforma de Trading de Activos Tokenizados — Solidity + dApp

End-to-end de una plataforma regulada de compra-venta de activos
tokenizados sobre **Sepolia**: contratos Solidity (Foundry) + dApp
React/Vite/TypeScript con `viem` + `wagmi v2` + RainbowKit.

| Parte | Contenido |
|---|---|
| **Parte 1** — `contracts/`, `test/`, `script/` | CBDC (ERC-20), registro de activos (ERC-1155), mercado primario y mercado secundario DvP. Suite Foundry completa. |
| **Parte 2** — `frontend/` | dApp con conexión multi-wallet, paneles para cada contrato y liquidación DvP atómica. |

![dapp](dapp-initial.png)

---

## Quick start

### Requisitos previos

| Herramienta | Versión | Para qué |
|---|---|---|
| Node.js | ≥ 20 | Frontend (Vite + React) |
| npm | ≥ 10 | Gestor de paquetes |
| Foundry (`forge`) | stable | Compilar y testear los contratos |
| MetaMask (u otra wallet) | — | Firmar transacciones en Sepolia |
| ETH de Sepolia | gratis en https://sepoliafaucet.com | Gas para tx |

> Foundry se instala con `curl -L https://foundry.paradigm.xyz | bash && foundryup`.
> En Windows: `irm https://foundry.paradigm.xyz/install.ps1 | iex; foundryup`.

### A) Usar la dApp con los contratos ya desplegados (recomendado)

Los 4 contratos están desplegados y verificados en **Sepolia**; sus
direcciones están hard-codeadas en `frontend/src/config/contracts.ts`,
por lo que el frontend funciona sin necesidad de redesplegar nada.

```bash
# 1. Clonar con submódulos (OpenZeppelin + forge-std)
git clone --recurse-submodules <repo-url> activos-tokenizados
cd activos-tokenizados
# Si olvidaste --recurse-submodules:
git submodule update --init --recursive

# 2. Configurar variables de entorno (un único .env raíz)
cp .env.example .env
# Editar .env y rellenar al menos:
#   VITE_WALLETCONNECT_PROJECT_ID  (gratis en https://cloud.walletconnect.com)
# Opcional: VITE_ALCHEMY_KEY para mejorar el rate limit del RPC.

# 3. Arrancar el frontend
cd frontend
npm install
npm run dev                # http://localhost:5173
```

Una vez abierta la dApp:
1. Conectar wallet (MetaMask u otra) desde el botón de RainbowKit.
2. Si la wallet no está en Sepolia, el `NetworkGuard` muestra un botón
   para hacer switch automático.
3. Obtener algo de EURD desde el `CBDCPanel` (si la wallet conectada es
   el owner) o pedírselo al owner.
4. Comprar participaciones en el `PrimaryMarketPanel` (approve EURD → buy)
   y operar en el `MarketplacePanel` (placeOrder / executeOrder DvP).

### B) Compilar / testear / desplegar los contratos

```bash
# Submódulos ya instalados por el clone con --recurse-submodules
forge build
forge test -vv

# Re-desplegar (opcional, sólo si quieres tus propias addresses)
forge script script/Deploy.s.sol:Deploy --rpc-url sepolia --broadcast --verify -vvvv
# Si re-despliegas, actualiza frontend/src/config/contracts.ts con las nuevas addresses.
```

> Variables que consumen los scripts: `SEPOLIA_RPC_URL`, `PRIVATE_KEY`,
> `ETHERSCAN_API_KEY` (verify) y `PRIVATE_KEY_2` (sólo para
> `script/Interact.s.sol`, demo end-to-end con dos wallets).

---

# Parte 1 — Contratos

## Decisiones de diseño

| Componente            | Estándar                                | Por qué |
|-----------------------|-----------------------------------------|---------|
| `CBDCToken`           | **ERC-20** + Pausable + Ownable          | La CBDC es efectivo plenamente fungible: ERC-20 es el ajuste natural. Pausable y mint/burn centralizados modelan el control del regulador. |
| `FinancialAssets`     | **ERC-1155** + Supply + Pausable + Ownable | El fondo emite varios productos (bonos, participaciones, …). ERC-1155 representa *muchos* productos fungibles-por-id en un solo contrato: despliegue más barato, operaciones batch y registro sencillo. Cada `tokenId` es un producto financiero; el balance es el número de participaciones del titular. |
| `AssetIssuer`         | Custom (usa `ERC1155Holder`)             | Custodia el inventario y vende contra CBDC al precio fijado por el admin. |
| `DvPMarketplace`      | Custom (usa `ERC1155Holder`)             | Order book P2P con escrow al listar y liquidación atómica. |

### ¿Por qué ERC-1155 y no un ERC-20 / ERC-721 por producto?
- Las participaciones del mismo producto son fungibles entre sí → ERC-721 no
  encaja.
- Múltiples productos distintos → desplegar un ERC-20 por producto es caro y
  operacionalmente pesado. ERC-1155 permite registrar un producto nuevo con
  una sola transacción y soporta transferencias batch nativamente.

### ¿Por qué escrow al listar en lugar de DvP solo con approval?
El escrow al listar garantiza que el inventario listado está realmente
disponible cuando el comprador ejecuta la compra. Esto elimina los "listados
fantasma" donde el vendedor ya movió o vendió los activos en otro sitio
después de listarlos, y es el modelo que mejor encaja con un *Delivery vs
Payment* regulado donde la certeza de liquidación es prioritaria. El coste
adicional es una transferencia ERC-1155 extra al listar y al cancelar.

### Garantía de atomicidad (DvP)
`executeOrder` ejecuta ambas patas en la misma transacción:
1. CBDC del comprador → vendedor (y fee del protocolo → fee recipient).
2. Participaciones en escrow → comprador.

Si cualquiera de las transferencias revierte, la transacción entera revierte:
no existe estado de medio-liquidado.

## Buenas prácticas aplicadas
- **Errores personalizados** en lugar de strings (gas + datos estructurados).
- **Checks-Effects-Interactions** + `ReentrancyGuard` en todos los entry
  points externos que mueven dinero y activos a la vez.
- **`SafeERC20`** para todas las transferencias de CBDC (compatible con
  ERC-20 no estándar).
- **`ERC1155Holder`** en los contratos que custodian participaciones.
- **`immutable`** para las direcciones de los tokens en `AssetIssuer` y
  `DvPMarketplace`.
- **`Pausable`** como circuit-breaker en cada contrato de cara al usuario.
- Eventos en cada operación relevante para indexación off-chain (subgraphs,
  dashboards).
- **Cap del fee** (≤ 10%) para proteger al comprador frente a abuso del
  admin.
- Guardia anti self-trade en el marketplace.

## Estructura del repositorio
```
contracts/
  CBDCToken.sol          // ERC-20 stablecoin (euro digital)
  FinancialAssets.sol    // ERC-1155 registro de productos tokenizados
  AssetIssuer.sol        // Mercado primario: CBDC -> participaciones
  DvPMarketplace.sol     // Mercado secundario: DvP P2P con escrow
script/
  Deploy.s.sol           // Bootstrap completo on-chain
  Interact.s.sol         // Demo end-to-end primario + secundario
test/
  System.t.sol           // Suite Foundry de los 4 contratos
frontend/                // dApp React + Vite + TS (ver Parte 2)
lib/                     // submódulos: openzeppelin-contracts, forge-std
foundry.toml
.env.example             // Variables centralizadas (Foundry + Vite)
.editorconfig            // LF + UTF-8, 2/4 spaces
LICENSE                  // MIT
```

## Compilación y verificación

Las dependencias (`OpenZeppelin` y `forge-std`) están declaradas como
submódulos en `.gitmodules`, así que un `git clone --recurse-submodules`
(o `git submodule update --init --recursive` tras el clone) las trae sin
necesidad de `forge install`. Después:

```bash
forge build
forge test -vv
```

## Cómo se ejecuta el sistema (operativa on-chain)

### A. Bootstrap 

1. Desplegar `CBDCToken(initialIssuer)` — el `initialIssuer` es el fondo /
   regulador.
2. Desplegar `FinancialAssets(baseUri, initialOwner)`.
3. Para cada producto, el owner llama `registerAsset(id, name, isin)`.
4. Desplegar `AssetIssuer(cbdc, assets, initialOwner)`.
5. El owner emite inventario **al issuer**:
   `assets.mint(issuer, id, supply)` y publica precios:
   `issuer.listAsset(id, pricePerUnit)`.
6. El owner mintea CBDC para los inversores onboardeados:
   `cbdc.mint(investor, amount)`.
7. Desplegar `DvPMarketplace(cbdc, assets, owner, feeRecipient, feeBps)`.

### B. Compra inicial (mercado primario)

1. El inversor aprueba al issuer para tirar de su CBDC:
   `cbdc.approve(issuer, totalCost)`.
2. El inversor llama `issuer.buy(assetId, amount)`.
3. El CBDC va inversor → issuer; las participaciones van issuer → inversor.

### C. Compraventa entre inversores (Delivery vs Payment)

Lado vendedor:
1. `assets.setApprovalForAll(market, true)` (una vez por wallet).
2. `market.placeOrder(assetId, amount, pricePerUnit)` — las participaciones
   pasan al escrow del marketplace.

Lado comprador:
1. `market.quote(orderId, amount)` (`gross + fee`).
2. `cbdc.approve(market, total)`.
3. `market.executeOrder(orderId, amount)` — DvP atómico.

Cancelación:
- El vendedor llama `market.cancelOrder(orderId)`; el escrow restante se
  devuelve.

## Tests

`test/System.t.sol` cubre:
- CBDC: metadata, permisos de mint/burn, comportamiento del pause.
- FinancialAssets: registro, mint/burn, tracking de supply, control de
  acceso.
- AssetIssuer: compra happy path, reverts (no listado / cantidad cero /
  inventario insuficiente), pause, actualización de precio, retirada de
  proceeds.
- DvPMarketplace: flujo completo place + execute con fee, ejecuciones
  parciales, cancelación, revert si cancela un tercero, revert si pides más
  del remanente, revert self-trade, revert tras orden completada, cap del
  fee, pause, **atomicidad** (escrow intacto cuando la pata de pago falla).

```bash
forge test -vv
```

## Despliegue y demo on-chain (Sepolia)

Sepolia (`chainId 11155111`), desplegado y verificado end-to-end.

### A. Despliegue (`script/Deploy.s.sol`)

```bash
forge script script/Deploy.s.sol:Deploy --rpc-url sepolia --broadcast -vvvv
```

Bootstrap completo en una sola ejecución:
1. Despliega `CBDCToken` (owner = deployer).
2. Despliega `FinancialAssets` (owner = deployer).
3. Registra el activo de ejemplo `id=1` "Bono Soberano UE 2030"
   (ISIN `EU000BOND2030`).
4. Despliega `AssetIssuer`.
5. Mintea 1.000.000 unidades del bono al issuer y publica precio
   `100 EURD/unidad`.
6. Mintea 10.000.000 EURD al deployer.
7. Despliega `DvPMarketplace` con fee `50 bps` (0,5%).

Direcciones desplegadas:

| Contrato            | Address                                       | Etherscan |
|---------------------|-----------------------------------------------|-----------|
| `CBDCToken`         | `0x69C10C433FDe58dDE4d956bAbF94DcA6E696415F`  | [link](https://sepolia.etherscan.io/address/0x69C10C433FDe58dDE4d956bAbF94DcA6E696415F) |
| `FinancialAssets`   | `0x08F1a02b917D0EA3BA6aF11238C2837b13d41615`  | [link](https://sepolia.etherscan.io/address/0x08F1a02b917D0EA3BA6aF11238C2837b13d41615) |
| `AssetIssuer`       | `0x0D0940F2973a3B1fafb57262Ec8FDf5AE77Fa66D`  | [link](https://sepolia.etherscan.io/address/0x0D0940F2973a3B1fafb57262Ec8FDf5AE77Fa66D) |
| `DvPMarketplace`    | `0xCF4E9A9AE2e14Cf6eD0fAf162abe9A1f33FF3Fd0`  | [link](https://sepolia.etherscan.io/address/0xCF4E9A9AE2e14Cf6eD0fAf162abe9A1f33FF3Fd0) |

Hashes de las 8 transacciones de bootstrap (`status = 0x1`):

| # | Tx                                                                       | Operación                                  |
|---|--------------------------------------------------------------------------|--------------------------------------------|
| 1 | `0xb58cdbc70988b8d3efbdfe827ece2487f9eb1b0afe760666942c2a773f4e17d7`     | `CREATE CBDCToken`                         |
| 2 | `0xce2d2b50ac968094c2d15c26a8c8a0fc4703ae13804a48e4a158183c9ef0194c`     | `CREATE FinancialAssets`                   |
| 3 | `0x5f3a922b6324fbf536c91dcc06e28950e17fb6c25ca80d3e3601bf07027bc596`     | `registerAsset(1, "Bono...", "EU000…")`    |
| 4 | `0x5c1fbf3cabaa2e731f6cef282588c12827c6c4fd11e5d5484b9041a3a3c6185a`     | `CREATE AssetIssuer`                       |
| 5 | `0x7e029a9ecff7b75fbedbd8c2c3c32506301e05fed3fb380e351aa32acddeb703`     | `assets.mint(issuer, 1, 1_000_000)`        |
| 6 | `0xa621b35c5dd6fd0a9fbe824b132ec9e874649d7f1834eb7178d73ea30ff54c74`     | `issuer.listAsset(1, 100e18)`              |
| 7 | `0x2b9241f07b391a808bbbd6069f4649c6ad7c105792a5241de2a95f48f311741f`     | `cbdc.mint(deployer, 10_000_000e18)`       |
| 8 | `0x4f5c10bbd95ae6c27e6169e23ab268dc838e0150ce83bdb03855f436e4a52870`     | `CREATE DvPMarketplace (fee 0.5%)`         |

### B. Demo end-to-end (`script/Interact.s.sol`)

```bash
forge script script/Interact.s.sol:Interact --rpc-url sepolia --broadcast -vvvv
```

Ciclo completo con dos wallets (deployer como vendedor; wallet 2 derivada
del mismo mnemonic con `--mnemonic-index 1` como comprador, para evitar el
revert anti self-trade).

**Fase A — vendedor (deployer):**
1. `cbdc.approve(issuer, max)`.
2. `issuer.buy(1, 1000)` → 1.000 unidades a 100 EURD/u = 100.000 EURD.
3. `assets.setApprovalForAll(market, true)`.
4. `market.placeOrder(1, 500, 110e18)` → orden `id=1`, 500 unidades a
   110 EURD/u (markup del 10% sobre primario). Las 500 unidades pasan al
   escrow del marketplace.
5. `cbdc.mint(buyer, 100_000e18)` → fondea wallet 2.
6. Transfiere `0,01 ETH` a wallet 2 para gas.

**Fase B — comprador secundario (wallet 2):**
7. `cbdc.approve(market, max)`.
8. `market.quote(1, 200)` → `gross = 22.000`, `fee = 110`, `total = 22.110`
   EURD.
9. `market.executeOrder(1, 200)` → DvP atómico.

**Verificación matemática:**
- Gross = 200 × 110 = **22.000 EURD** ✓
- Fee 50 bps = 22.000 × 0,005 = **110 EURD** ✓
- Total comprador = **22.110 EURD** ✓

**Estado final on-chain:**

| Wallet                     | EURD                | Bono UE 2030 |
|----------------------------|---------------------|--------------|
| Deployer (seller / fee)    | 9.922.110           | 500          |
| Wallet 2 (comprador 2º)    | 77.890              | 200          |
| `AssetIssuer`              | 100.000             | 999.000      |
| `DvPMarketplace` (escrow)  | 0                   | 300 (orden 1 viva) |

Hashes de las 8 transacciones de la demo:

| # | Tx                                                                       | Operación                                  |
|---|--------------------------------------------------------------------------|--------------------------------------------|
| 1 | `0xdb248ce6dbf93eb92a202c64a126b915521c394d2d595ec8f7b7ae974a83e9a1`     | `cbdc.approve(issuer, max)` (seller)       |
| 2 | `0x781d3268ff7242f57ca5ce41540ec41ea54cc88f21e0d682f3e0e72c0beb8a15`     | `issuer.buy(1, 1000)`                      |
| 3 | `0xfda12cb8c2d526c7f20a5021db2aee1f3b3c9a29b09a4fb061cbee1f7523b2d7`     | `assets.setApprovalForAll(market, true)`   |
| 4 | `0xb9cc02d65d5cd0d2167c63ac76b097328619a22f8ea53ce3ee5fd5a18791402f`     | `market.placeOrder(1, 500, 110e18)`        |
| 5 | `0xf372ec756c74104e2785ab9e0d73b68ce7956ca775805e09d22d1ed43fda2be2`     | `cbdc.mint(buyer, 100_000e18)`             |
| 6 | `0x4d605cf9f94131ea532988381e37bc6176e1a405da74206a2f2bd6819f9bbd11`     | Transferencia ETH a wallet 2 (gas)         |
| 7 | `0x1531acf1e7405c9ef6ccd4b5e0e7b0845a08cc72c9f6d34e6f7d36f23db0edb0`     | `cbdc.approve(market, max)` (buyer)        |
| 8 | `0xacd3e4842d8d341d62b66cc1360523ef6fe987e7dab30feee2b2e1b40ef79d28`     | `market.executeOrder(1, 200)` — **DvP**    |

### C. Atomicidad DvP demostrada en producción de testnet

La transacción `0xacd3e4842d8d341d62b66cc1360523ef6fe987e7dab30feee2b2e1b40ef79d28`
incluye en el mismo recibo las tres transferencias del DvP:
- `cbdc.transferFrom(buyer → seller, 22.000)`
- `cbdc.transferFrom(buyer → feeRecipient, 110)`
- `assets.safeTransferFrom(escrow → buyer, 200)`

Si cualquiera de las patas hubiese fallado, la transacción entera habría
revertido y ningún movimiento habría quedado parcialmente aplicado.

### D. Reproducibilidad

Los archivos `broadcast/Deploy.s.sol/11155111/run-latest.json` y
`broadcast/Interact.s.sol/11155111/run-latest.json` contienen la traza
completa: hashes, calldata, argumentos decodificados, gas usado y bloque.

---

# Parte 2 — Frontend (dApp)

Aplicación descentralizada (React 19 + Vite + TypeScript) que actúa como
capa de interacción entre los inversores y los contratos desplegados en
Sepolia.

## Stack

| Capa | Tecnología | Por qué |
|---|---|---|
| Bundler / scaffold | **Vite** + React 19 + TypeScript | DX moderna, build rápido. |
| Conexión Web3 | **viem** + **wagmi v2** | Tipos derivados del ABI, hooks declarativos, mejor DX que `ethers v6` para TS estricto. |
| UX wallet | **RainbowKit v2** | Multi-wallet listo para producción, dark theme, switch chain. Sustituye a `web3onboard` recomendado por el enunciado. |
| Estado server | **@tanstack/react-query** | Requerido por wagmi v2; cachea reads y refetch tras tx. |
| Notificaciones | **sonner** | Feedback de tx (idle / signing / pending / success / error). |
| UI | **shadcn/ui** + **Cult UI** (border-beam) | Componentes accesibles + animaciones. |

> **Alternativas evaluadas**: el enunciado recomendaba
> `ethers.js v6 + web3onboard`. Se eligió **viem + wagmi v2 + RainbowKit**
> porque (1) viem ofrece tipado exhaustivo a partir del ABI sin codegen,
> (2) wagmi v2 elimina el boilerplate de providers/signers, y (3) RainbowKit
> cubre conexión multi-wallet con UX pulida y switch-chain nativo.

## Estructura

```
frontend/
├─ src/
│  ├─ abi/                 # JSON ABIs extraídas de `out/` (forge build)
│  ├─ components/          # Header, NetworkGuard, *Panel, Hero
│  ├─ hooks/               # useOwners, useRegisteredAssets, useOrders
│  ├─ config/              # wagmi.ts (chain + RPC), contracts.ts (addresses + ABIs)
│  ├─ lib/                 # format.ts, tx.ts, utils.ts
│  ├─ App.tsx              # layout principal con NetworkGuard + paneles
│  └─ main.tsx             # WagmiProvider + QueryClient + RainbowKit + Toaster
└─ vite.config.ts          # envDir apunta al .env raíz
```

## Funcionalidades

- **Conexión wallet** (RainbowKit) con detección de red; guard de switch a
  Sepolia si no es la red activa.
- **CBDC (EURD)**: balance, total supply, transferencia, mint (sólo owner).
- **Activos tokenizados (ERC-1155)**: listado de activos registrados,
  posiciones del usuario (`balanceOfBatch`), registro + mint (sólo owner).
- **Mercado primario (`AssetIssuer`)**: precio, listado e inventario;
  approve EURD → buy; sección admin (`listAsset` / `updatePrice` /
  `delistAsset`).
- **Mercado secundario DvP (`DvPMarketplace`)**: publicar órdenes (escrow
  vía `setApprovalForAll` + `placeOrder`), order book con `quote` en vivo,
  ejecutar parcialmente o cancelar.
- **Guards de UX**: deshabilita acciones si la wallet no tiene saldo /
  inventario suficiente; muestra el motivo en rojo.

## Desarrollo

```bash
cd frontend
npm install
npm run dev          
npm run build        # producción → dist/
npm run lint
```

> Las variables de entorno se leen del `.env` raíz (centralizado).
> Vite las recoge gracias a `envDir: ".."` en `vite.config.ts`.

## Decisiones de diseño (frontend)

- **Hard-code de addresses** en `config/contracts.ts` en lugar de `.env`:
  los addresses de la Parte 1 son inmutables (testnet entregada), no rotan
  por entorno. Mantenerlas en código asegura que el repo es auto-contenido.
- **Descubrimiento de activos / órdenes vía `getLogs`**: evita un endpoint
  off-chain. Limitación: depende de que el RPC soporte `eth_getLogs` con
  rango amplio. Fallback: el usuario puede operar por ID manual.
- **Approval `maxUint256`** en CBDC al market e issuer para evitar firmas
  repetidas durante la demo. En producción se acotaría al gasto exacto.
- **NetworkGuard** envuelve toda la UI funcional: ningún `write` se intenta
  fuera de Sepolia.
- **Feedback de tx** unificado: `useWriteContract` +
  `useWaitForTransactionReceipt` + `sonner` por panel. El estado se
  invalida y se refetcha tras confirmación.
- **Owner-gating en cliente**: las acciones administrativas se renderizan
  sólo si la wallet conectada coincide con `owner()`. La seguridad real
  está en los contratos (`onlyOwner`); el gating del cliente es UX.

## (Requisitos → UI component)

| Requisito enunciado | Componente |
|---|---|
| Conexión wallet + Sepolia | `Header` (RainbowKit) + `NetworkGuard` |
| Balance CBDC | `CBDCPanel` |
| Mint CBDC (owner) | `CBDCPanel` (sección owner) |
| Transferencia CBDC | `CBDCPanel` |
| Mint nuevos activos (owner) | `AssetsPanel` (sección owner) |
| Compra | `PrimaryMarketPanel` (`issuer.buy`) |
| Venta | `MarketplacePanel` (`placeOrder`) |
| Intercambio activos | `MarketplacePanel` (`executeOrder` DvP) |

---

## Variables de entorno (centralizadas)

Un único `.env` en la raíz alimenta tanto a Foundry (scripts) como al
frontend (Vite lo lee vía `envDir: ".."`).

```
# Foundry / scripts
SEPOLIA_RPC_URL=
PRIVATE_KEY=
ETHERSCAN_API_KEY=
PRIVATE_KEY_2=

# Frontend (Vite inyecta VITE_* en el bundle, no son secretas)
VITE_WALLETCONNECT_PROJECT_ID=...
VITE_ALCHEMY_KEY=
```
## Mejoras pendientes

### Validar registro de activo en `AssetIssuer.listAsset` (on-chain)

`AssetIssuer.listAsset(id, unitPrice)` actualmente solo comprueba que
`unitPrice > 0` y marca el activo como listado, sin verificar que `id`
esté previamente registrado en `FinancialAssets`. Esto permite al owner
del issuer publicar precios para IDs huérfanos.

**Mitigación actual (frontend):** el panel del mercado primario valida que
el ID exista en el catálogo de `FinancialAssets` antes de permitir el
listado.

**Fix propuesto on-chain:** añadir una llamada a
`FinancialAssets.assetInfo(id)` dentro de `listAsset` y revertir si
`registered == false`. Requiere exponer la interfaz mínima
`IFinancialAssets` con `assetInfo(uint256)` y un error nuevo
`Issuer_AssetNotRegistered(uint256 id)`. Implica redeploy del
`AssetIssuer` y actualización de la address en
`frontend/src/config/contracts.ts`.

---

## Licencia

MIT — ver [LICENSE](LICENSE).
