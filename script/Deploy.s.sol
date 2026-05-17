// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console2} from "forge-std/Script.sol";
import {CBDCToken} from "../contracts/CBDCToken.sol";
import {FinancialAssets} from "../contracts/FinancialAssets.sol";
import {AssetIssuer} from "../contracts/AssetIssuer.sol";
import {DvPMarketplace} from "../contracts/DvPMarketplace.sol";

/**
 * @title Deploy
 * @notice Script de despliegue del sistema completo en testnet (p. ej. Sepolia).
 *         Despliega los 4 contratos, registra un activo de ejemplo, mintea
 *         inventario al issuer, lista precio, y mintea CBDC al deployer para
 *         poder probar compras desde la misma cuenta.
 *
 * Uso:
 *   forge script script/Deploy.s.sol:Deploy \
 *     --rpc-url sepolia --broadcast --verify -vvvv
 */
contract Deploy is Script {
    // Parámetros de ejemplo del activo a registrar.
    uint256 constant ASSET_ID         = 1;
    string  constant ASSET_NAME       = "Bono Soberano UE 2030";
    string  constant ASSET_ISIN       = "EU000BOND2030";
    uint256 constant ASSET_SUPPLY     = 1_000_000;       // unidades
    uint256 constant ASSET_PRICE      = 100 * 1e18;      // 100 EURD por unidad

    // CBDC inicial al deployer para poder probar compras.
    uint256 constant CBDC_MINT_DEPLOYER = 10_000_000 * 1e18; // 10M EURD

    // Marketplace fee.
    uint256 constant MARKET_FEE_BPS = 50; // 0.5%

    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address deployer    = vm.addr(deployerKey);

        console2.log("Deployer:", deployer);
        console2.log("Balance :", deployer.balance);

        vm.startBroadcast(deployerKey);

        // 1. CBDC (euro digital simulado).
        CBDCToken cbdc = new CBDCToken(deployer);
        console2.log("CBDCToken         :", address(cbdc));

        // 2. Registro de activos financieros tokenizados.
        FinancialAssets assets = new FinancialAssets(
            "https://example.com/assets/{id}.json",
            deployer
        );
        console2.log("FinancialAssets   :", address(assets));

        // 3. Registrar el activo de ejemplo.
        assets.registerAsset(ASSET_ID, ASSET_NAME, ASSET_ISIN);

        // 4. Mercado primario.
        AssetIssuer issuer = new AssetIssuer(address(cbdc), address(assets), deployer);
        console2.log("AssetIssuer       :", address(issuer));

        // 5. Mintear inventario al issuer y publicar precio.
        assets.mint(address(issuer), ASSET_ID, ASSET_SUPPLY);
        issuer.listAsset(ASSET_ID, ASSET_PRICE);

        // 6. Mintear CBDC al deployer para probar compras end-to-end.
        cbdc.mint(deployer, CBDC_MINT_DEPLOYER);

        // 7. Mercado secundario DvP.
        DvPMarketplace market = new DvPMarketplace(
            address(cbdc),
            address(assets),
            deployer,        // owner
            deployer,        // feeRecipient
            MARKET_FEE_BPS
        );
        console2.log("DvPMarketplace    :", address(market));

        vm.stopBroadcast();

        console2.log("--- Resumen ---");
        console2.log("Asset ID registrado :", ASSET_ID);
        console2.log("Inventario al issuer:", ASSET_SUPPLY);
        console2.log("Precio por unidad   :", ASSET_PRICE);
        console2.log("CBDC al deployer    :", CBDC_MINT_DEPLOYER);
    }
}
