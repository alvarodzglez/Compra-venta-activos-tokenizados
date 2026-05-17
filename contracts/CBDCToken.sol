// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Pausable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title CBDCToken
 * @notice Stablecoin regulada simulada (euro digital). ERC20 + Pausable + Ownable.
 * @dev El owner representa a la autoridad emisora (banco central / regulador)
 *      y es el único autorizado para mintear o quemar supply. Pausable provee
 *      un circuit-breaker para situaciones de emergencia (congelación por
 *      compliance).
 */
contract CBDCToken is ERC20, ERC20Pausable, Ownable {
    error CBDC_ZeroAddress();
    error CBDC_ZeroAmount();

    constructor(address initialIssuer)
        ERC20("Digital Euro (Simulated)", "EURD")
        Ownable(initialIssuer)
    {
        if (initialIssuer == address(0)) revert CBDC_ZeroAddress();
    }

    function mint(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert CBDC_ZeroAddress();
        if (amount == 0) revert CBDC_ZeroAmount();
        _mint(to, amount);
    }

    function burn(address from, uint256 amount) external onlyOwner {
        if (amount == 0) revert CBDC_ZeroAmount();
        _burn(from, amount);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ERC20Pausable y ERC20 comparten `_update` en OZ v5; resolvemos override.
    function _update(address from, address to, uint256 value)
        internal
        override(ERC20, ERC20Pausable)
    {
        super._update(from, to, value);
    }
}
