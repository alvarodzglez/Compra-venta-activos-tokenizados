// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {ERC1155Pausable} from "@openzeppelin/contracts/token/ERC1155/extensions/ERC1155Pausable.sol";
import {ERC1155Supply} from "@openzeppelin/contracts/token/ERC1155/extensions/ERC1155Supply.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title FinancialAssets
 * @notice Registro multi-activo de productos financieros tokenizados.
 *         ERC1155 con supply tracking y pausabilidad.
 * @dev Cada `tokenId` representa un producto financiero distinto (p. ej.
 *      una serie de bonos, una clase de participaciones de fondo). Las
 *      participaciones son fungibles dentro de un tokenId. Guardar todos
 *      los productos en un único contrato ERC1155 es más barato que
 *      desplegar un ERC20 por producto y permite operaciones batch.
 */
contract FinancialAssets is ERC1155, ERC1155Pausable, ERC1155Supply, Ownable {
    error Asset_AlreadyRegistered(uint256 id);
    error Asset_NotRegistered(uint256 id);
    error Asset_ZeroAddress();
    error Asset_ZeroAmount();

    struct AssetInfo {
        string name;        // nombre del producto legible por humanos
        string isin;        // ISIN o identificador externo opcional
        bool registered;
    }

    mapping(uint256 => AssetInfo) private _assets;

    event AssetRegistered(uint256 indexed id, string name, string isin);
    event AssetMinted(uint256 indexed id, address indexed to, uint256 amount);
    event AssetBurned(uint256 indexed id, address indexed from, uint256 amount);

    constructor(string memory baseUri, address initialOwner)
        ERC1155(baseUri)
        Ownable(initialOwner)
    {
        if (initialOwner == address(0)) revert Asset_ZeroAddress();
    }

    function registerAsset(uint256 id, string calldata name, string calldata isin) external onlyOwner {
        if (_assets[id].registered) revert Asset_AlreadyRegistered(id);
        _assets[id] = AssetInfo({name: name, isin: isin, registered: true});
        emit AssetRegistered(id, name, isin);
    }

    function mint(address to, uint256 id, uint256 amount) external onlyOwner {
        if (to == address(0)) revert Asset_ZeroAddress();
        if (amount == 0) revert Asset_ZeroAmount();
        if (!_assets[id].registered) revert Asset_NotRegistered(id);
        _mint(to, id, amount, "");
        emit AssetMinted(id, to, amount);
    }

    function burn(address from, uint256 id, uint256 amount) external onlyOwner {
        if (amount == 0) revert Asset_ZeroAmount();
        _burn(from, id, amount);
        emit AssetBurned(id, from, amount);
    }

    function setURI(string calldata newUri) external onlyOwner {
        _setURI(newUri);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    function getAsset(uint256 id) external view returns (AssetInfo memory) {
        if (!_assets[id].registered) revert Asset_NotRegistered(id);
        return _assets[id];
    }

    function isRegistered(uint256 id) external view returns (bool) {
        return _assets[id].registered;
    }

    // OZ v5: _update es el hook unificado para transfers/mints/burns.
    function _update(address from, address to, uint256[] memory ids, uint256[] memory values)
        internal
        override(ERC1155, ERC1155Pausable, ERC1155Supply)
    {
        super._update(from, to, ids, values);
    }
}
