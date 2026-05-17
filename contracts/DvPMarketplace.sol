// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title DvPMarketplace
 * @notice Marketplace P2P de mercado secundario con modelo de liquidación
 *         Delivery vs Payment (DvP). Los vendedores depositan en escrow las
 *         participaciones ERC1155; los compradores pagan CBDC y reciben las
 *         participaciones de forma atómica en la misma transacción.
 *
 * @dev ¿Por qué escrow al listar y no pull-on-buy?
 *      El escrow garantiza que el inventario listado está disponible en el
 *      momento de la ejecución, eliminando los listados "fantasma" en los que
 *      el vendedor movió o vendió los activos en otro sitio tras listarlos.
 *      El coste es una transferencia ERC1155 extra al listar/cancelar; es
 *      asumible en un diseño DvP regulado donde la certeza de liquidación es
 *      prioritaria.
 *
 *      Atomicidad: en `executeOrder` se tira primero del CBDC del comprador
 *      y luego se libera el escrow de participaciones. Ambas operaciones
 *      ocurren en la misma transacción; si cualquiera falla, el tx entero
 *      revierte → no hay liquidaciones a medias.
 *
 *      Fee opcional del protocolo en basis points, pagado por el comprador
 *      adicionalmente al precio listado (el vendedor recibe el precio
 *      cotizado íntegro).
 */
contract DvPMarketplace is ERC1155Holder, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // --- Immutables ---
    IERC20   public immutable cbdc;
    IERC1155 public immutable assets;

    // --- Configuración del fee ---
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MAX_FEE_BPS = 1_000; // cap duro 10%
    uint256 public feeBps;        // p. ej. 50 = 0.5%
    address public feeRecipient;

    // --- Order book ---
    struct Order {
        address seller;
        uint256 assetId;
        uint256 amount;        // cantidad restante
        uint256 pricePerUnit;  // CBDC por unidad de participación
        bool    active;
    }

    mapping(uint256 => Order) public orders;
    uint256 public nextOrderId = 1;

    // --- Errors ---
    error DvP_ZeroAddress();
    error DvP_AmountZero();
    error DvP_PriceZero();
    error DvP_OrderInactive(uint256 orderId);
    error DvP_NotSeller(uint256 orderId);
    error DvP_AmountExceedsRemaining(uint256 orderId, uint256 requested, uint256 remaining);
    error DvP_FeeTooHigh(uint256 bps);
    error DvP_SelfTrade();

    // --- Events ---
    event OrderPlaced(uint256 indexed orderId, address indexed seller, uint256 indexed assetId, uint256 amount, uint256 pricePerUnit);
    event OrderCancelled(uint256 indexed orderId, uint256 returnedAmount);
    event OrderExecuted(uint256 indexed orderId, address indexed buyer, address indexed seller, uint256 amount, uint256 grossPaid, uint256 feePaid);
    event FeeUpdated(uint256 newFeeBps, address indexed newRecipient);

    constructor(
        address cbdcAddr,
        address assetsAddr,
        address initialOwner,
        address initialFeeRecipient,
        uint256 initialFeeBps
    ) Ownable(initialOwner) {
        if (cbdcAddr == address(0) || assetsAddr == address(0) ||
            initialOwner == address(0) || initialFeeRecipient == address(0)) {
            revert DvP_ZeroAddress();
        }
        if (initialFeeBps > MAX_FEE_BPS) revert DvP_FeeTooHigh(initialFeeBps);

        cbdc          = IERC20(cbdcAddr);
        assets        = IERC1155(assetsAddr);
        feeRecipient  = initialFeeRecipient;
        feeBps        = initialFeeBps;
    }

    // =========================================================
    //                    Admin
    // =========================================================

    function setFee(uint256 newBps, address newRecipient) external onlyOwner {
        if (newBps > MAX_FEE_BPS) revert DvP_FeeTooHigh(newBps);
        if (newRecipient == address(0)) revert DvP_ZeroAddress();
        feeBps       = newBps;
        feeRecipient = newRecipient;
        emit FeeUpdated(newBps, newRecipient);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    // =========================================================
    //              Vendedor: listar / cancelar orden
    // =========================================================

    /**
     * @notice Lista una orden de venta de `amount` unidades de `assetId` a
     *         `pricePerUnit` CBDC.
     * @dev El llamante debe haber hecho previamente
     *      `setApprovalForAll(this, true)` en el ERC1155. Las participaciones
     *      se mueven al escrow de este contrato.
     * @return orderId Id de la nueva orden.
     */
    function placeOrder(uint256 assetId, uint256 amount, uint256 pricePerUnit)
        external
        whenNotPaused
        nonReentrant
        returns (uint256 orderId)
    {
        if (amount == 0)        revert DvP_AmountZero();
        if (pricePerUnit == 0)  revert DvP_PriceZero();

        orderId = nextOrderId++;
        orders[orderId] = Order({
            seller: msg.sender,
            assetId: assetId,
            amount: amount,
            pricePerUnit: pricePerUnit,
            active: true
        });

        emit OrderPlaced(orderId, msg.sender, assetId, amount, pricePerUnit);

        // Mover participaciones al escrow.
        assets.safeTransferFrom(msg.sender, address(this), assetId, amount, "");
    }

    /**
     * @notice Cancela una orden activa y recupera el escrow restante.
     */
    function cancelOrder(uint256 orderId) external nonReentrant {
        Order storage o = orders[orderId];
        if (!o.active) revert DvP_OrderInactive(orderId);
        if (o.seller != msg.sender) revert DvP_NotSeller(orderId);

        uint256 refund = o.amount;
        o.active = false;
        o.amount = 0;

        emit OrderCancelled(orderId, refund);

        assets.safeTransferFrom(address(this), msg.sender, o.assetId, refund, "");
    }

    // =========================================================
    //                  Comprador: ejecutar (DvP)
    // =========================================================

    /**
     * @notice Compra atómicamente `amount` unidades de la orden `orderId`.
     * @dev DvP: el CBDC del comprador y las participaciones en escrow del
     *      vendedor se mueven en la misma transacción; o ambas patas
     *      tienen éxito o el tx revierte.
     *      El comprador debe haber hecho `approve(this, gross + fee)`
     *      sobre el CBDC.
     */
    function executeOrder(uint256 orderId, uint256 amount)
        external
        whenNotPaused
        nonReentrant
    {
        Order storage o = orders[orderId];
        if (!o.active)          revert DvP_OrderInactive(orderId);
        if (amount == 0)        revert DvP_AmountZero();
        if (amount > o.amount)  revert DvP_AmountExceedsRemaining(orderId, amount, o.amount);
        if (msg.sender == o.seller) revert DvP_SelfTrade();

        uint256 gross = o.pricePerUnit * amount;
        uint256 fee   = (gross * feeBps) / BPS_DENOMINATOR;

        // --- Effects ---
        o.amount -= amount;
        if (o.amount == 0) o.active = false;

        address seller  = o.seller;
        uint256 assetId = o.assetId;

        emit OrderExecuted(orderId, msg.sender, seller, amount, gross, fee);

        // --- Interactions (Delivery vs Payment) ---
        // Pata Payment: comprador -> vendedor (gross), comprador -> feeRecipient (fee).
        cbdc.safeTransferFrom(msg.sender, seller, gross);
        if (fee > 0) {
            cbdc.safeTransferFrom(msg.sender, feeRecipient, fee);
        }
        // Pata Delivery: escrow -> comprador.
        assets.safeTransferFrom(address(this), msg.sender, assetId, amount, "");
    }

    // =========================================================
    //                    Views
    // =========================================================

    function getOrder(uint256 orderId) external view returns (Order memory) {
        return orders[orderId];
    }

    function quote(uint256 orderId, uint256 amount) external view returns (uint256 gross, uint256 fee, uint256 total) {
        Order memory o = orders[orderId];
        gross = o.pricePerUnit * amount;
        fee   = (gross * feeBps) / BPS_DENOMINATOR;
        total = gross + fee;
    }
}
