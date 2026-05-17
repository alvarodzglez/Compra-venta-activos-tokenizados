// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {CBDCToken} from "../contracts/CBDCToken.sol";
import {AssetIssuer} from "../contracts/AssetIssuer.sol";
import {DvPMarketplace} from "../contracts/DvPMarketplace.sol";

/**
 * @title Interact
 * @notice Demo end-to-end on-chain del sistema desplegado en Sepolia.
 *         Fase A (deployer = vendedor): compra inicial al issuer + lista
 *         orden en el marketplace.
 *         Fase B (wallet 2 = comprador secundario): aprueba CBDC y ejecuta
 *         compra DvP.
 *
 * Uso:
 *   forge script script/Interact.s.sol:Interact \
 *     --rpc-url sepolia --broadcast -vvvv
 *
 * Requiere en .env: PRIVATE_KEY (owner/vendedor) y PRIVATE_KEY_2 (comprador).
 */
contract Interact is Script {
    // Direcciones del despliegue en Sepolia.
    address constant CBDC   = 0x69C10C433FDe58dDE4d956bAbF94DcA6E696415F;
    address constant ASSETS = 0x08F1a02b917D0EA3BA6aF11238C2837b13d41615;
    address constant ISSUER = 0x0D0940F2973a3B1fafb57262Ec8FDf5AE77Fa66D;
    address constant MARKET = 0xCF4E9A9AE2e14Cf6eD0fAf162abe9A1f33FF3Fd0;

    // Parámetros de la demo.
    uint256 constant ASSET_ID         = 1;
    uint256 constant BUY_AMOUNT       = 1_000;          // unidades compradas al issuer
    uint256 constant LIST_AMOUNT      = 500;            // unidades listadas en el market
    uint256 constant LIST_PRICE       = 110 * 1e18;     // 110 EURD/unidad (10% markup)
    uint256 constant EXECUTE_AMOUNT   = 200;            // unidades ejecutadas por wallet 2
    uint256 constant CBDC_TO_BUYER    = 100_000 * 1e18; // CBDC minteado a wallet 2
    uint256 constant GAS_ETH_TO_BUYER = 0.01 ether;     // ETH para gas

    function run() external {
        uint256 sellerKey = vm.envUint("PRIVATE_KEY");
        uint256 buyerKey  = vm.envUint("PRIVATE_KEY_2");
        address seller    = vm.addr(sellerKey);
        address buyer     = vm.addr(buyerKey);

        console2.log("Seller (deployer):", seller);
        console2.log("Buyer  (wallet 2):", buyer);

        // ============================================================
        //   FASE A — Vendedor: compra primaria + listado en marketplace
        // ============================================================
        vm.startBroadcast(sellerKey);

        // 1. Aprueba al issuer para tirar de CBDC del comprador (deployer
        //    actúa como inversor primario aquí).
        IERC20(CBDC).approve(ISSUER, type(uint256).max);

        // 2. Compra BUY_AMOUNT unidades del Bono Soberano UE 2030.
        AssetIssuer(ISSUER).buy(ASSET_ID, BUY_AMOUNT);
        console2.log("[A] Compradas al issuer:", BUY_AMOUNT);

        // 3. Approval al marketplace para mover ERC1155.
        IERC1155(ASSETS).setApprovalForAll(MARKET, true);

        // 4. Lista LIST_AMOUNT unidades a LIST_PRICE EURD/unidad.
        uint256 orderId = DvPMarketplace(MARKET).placeOrder(
            ASSET_ID, LIST_AMOUNT, LIST_PRICE
        );
        console2.log("[A] Orden colocada. orderId:", orderId);

        // 5. Mintea CBDC al comprador secundario (deployer = owner CBDC).
        CBDCToken(CBDC).mint(buyer, CBDC_TO_BUYER);
        console2.log("[A] CBDC minteado a buyer:", CBDC_TO_BUYER);

        // 6. Envía ETH al buyer para que pueda pagar gas en su pata.
        (bool ok, ) = payable(buyer).call{value: GAS_ETH_TO_BUYER}("");
        require(ok, "gas top-up failed");
        console2.log("[A] ETH enviado para gas:", GAS_ETH_TO_BUYER);

        vm.stopBroadcast();

        // ============================================================
        //   FASE B — Comprador secundario: ejecuta DvP
        // ============================================================
        vm.startBroadcast(buyerKey);

        // 7. Aprueba CBDC al marketplace (gross + fee).
        IERC20(CBDC).approve(MARKET, type(uint256).max);

        // 8. Quote para verificar coste.
        (uint256 gross, uint256 fee, uint256 total) =
            DvPMarketplace(MARKET).quote(orderId, EXECUTE_AMOUNT);
        console2.log("[B] gross:", gross);
        console2.log("[B] fee  :", fee);
        console2.log("[B] total:", total);

        // 9. DvP atómico: paga CBDC y recibe participaciones ERC1155.
        DvPMarketplace(MARKET).executeOrder(orderId, EXECUTE_AMOUNT);
        console2.log("[B] executeOrder OK. units recibidas:", EXECUTE_AMOUNT);

        vm.stopBroadcast();

        console2.log("--- Demo end-to-end completada ---");
    }
}
