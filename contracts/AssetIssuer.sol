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
 * @title AssetIssuer
 * @notice Contrato de mercado primario: los inversores compran al fondo
 *         activos tokenizados recién emitidos pagando con CBDC a un precio
 *         fijo por unidad.
 * @dev El inventario ERC1155 se custodia en este contrato. El fondo (owner)
 *      pre-mintea los activos al issuer, fija el precio por unidad por
 *      assetId y puede retirar el CBDC recaudado. Los compradores pagan vía
 *      `transferFrom` de ERC20.
 *      Seguridad: CEI + ReentrancyGuard + SafeERC20 + Pausable.
 */
contract AssetIssuer is ERC1155Holder, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // --- Immutables ---
    IERC20  public immutable cbdc;
    IERC1155 public immutable assets;

    // --- State ---
    /// @dev precio expresado en la unidad mínima de CBDC por 1 unidad de participación.
    mapping(uint256 => uint256) public pricePerUnit;
    mapping(uint256 => bool)    public listed;

    // --- Errors ---
    error Issuer_AssetNotListed(uint256 id);
    error Issuer_AmountZero();
    error Issuer_InsufficientInventory(uint256 id, uint256 requested, uint256 available);
    error Issuer_PriceZero();
    error Issuer_ZeroAddress();

    // --- Events ---
    event AssetListed(uint256 indexed id, uint256 pricePerUnit);
    event AssetPriceUpdated(uint256 indexed id, uint256 newPricePerUnit);
    event AssetDelisted(uint256 indexed id);
    event Purchased(address indexed buyer, uint256 indexed id, uint256 amount, uint256 totalCost);
    event ProceedsWithdrawn(address indexed to, uint256 amount);
    event InventoryWithdrawn(uint256 indexed id, address indexed to, uint256 amount);

    constructor(address cbdcAddr, address assetsAddr, address initialOwner) Ownable(initialOwner) {
        if (cbdcAddr == address(0) || assetsAddr == address(0) || initialOwner == address(0)) {
            revert Issuer_ZeroAddress();
        }
        cbdc   = IERC20(cbdcAddr);
        assets = IERC1155(assetsAddr);
    }

    // =========================================================
    //                    Admin: listado
    // =========================================================

    function listAsset(uint256 id, uint256 unitPrice) external onlyOwner {
        if (unitPrice == 0) revert Issuer_PriceZero();
        pricePerUnit[id] = unitPrice;
        listed[id]       = true;
        emit AssetListed(id, unitPrice);
    }

    function updatePrice(uint256 id, uint256 newUnitPrice) external onlyOwner {
        if (!listed[id]) revert Issuer_AssetNotListed(id);
        if (newUnitPrice == 0) revert Issuer_PriceZero();
        pricePerUnit[id] = newUnitPrice;
        emit AssetPriceUpdated(id, newUnitPrice);
    }

    function delistAsset(uint256 id) external onlyOwner {
        if (!listed[id]) revert Issuer_AssetNotListed(id);
        listed[id] = false;
        emit AssetDelisted(id);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    // =========================================================
    //                    Público: compra
    // =========================================================

    /**
     * @notice Compra `amount` unidades del activo `id` al precio listado.
     * @dev Requiere que el comprador haya hecho previamente
     *      `cbdc.approve(this, totalCost)`.
     */
    function buy(uint256 id, uint256 amount) external whenNotPaused nonReentrant {
        if (!listed[id])    revert Issuer_AssetNotListed(id);
        if (amount == 0)    revert Issuer_AmountZero();

        uint256 inventory = assets.balanceOf(address(this), id);
        if (inventory < amount) {
            revert Issuer_InsufficientInventory(id, amount, inventory);
        }

        uint256 totalCost = pricePerUnit[id] * amount;

        // --- Effects ---
        emit Purchased(msg.sender, id, amount, totalCost);

        // --- Interactions ---
        cbdc.safeTransferFrom(msg.sender, address(this), totalCost);
        assets.safeTransferFrom(address(this), msg.sender, id, amount, "");
    }

    // =========================================================
    //                    Admin: tesorería
    // =========================================================

    function withdrawProceeds(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert Issuer_ZeroAddress();
        if (amount == 0)      revert Issuer_AmountZero();
        emit ProceedsWithdrawn(to, amount);
        cbdc.safeTransfer(to, amount);
    }

    function withdrawInventory(uint256 id, address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert Issuer_ZeroAddress();
        if (amount == 0)      revert Issuer_AmountZero();
        emit InventoryWithdrawn(id, to, amount);
        assets.safeTransferFrom(address(this), to, id, amount, "");
    }
}
