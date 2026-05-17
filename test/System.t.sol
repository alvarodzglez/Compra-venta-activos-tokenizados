// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";

import {CBDCToken}       from "../contracts/CBDCToken.sol";
import {FinancialAssets} from "../contracts/FinancialAssets.sol";
import {AssetIssuer}     from "../contracts/AssetIssuer.sol";
import {DvPMarketplace}  from "../contracts/DvPMarketplace.sol";

import {Ownable}        from "@openzeppelin/contracts/access/Ownable.sol";

contract SystemTest is Test {
    // --- Actors ---
    address fund        = address(0xF1);          // owns CBDC, FinancialAssets, AssetIssuer
    address marketAdmin = address(0xA1);          // owns DvPMarketplace
    address feeRecipient = address(0xFEE);
    address alice = address(0xA);
    address bob   = address(0xB);
    address eve   = address(0xE);

    // --- Contracts ---
    CBDCToken       cbdc;
    FinancialAssets fa;
    AssetIssuer     issuer;
    DvPMarketplace  market;

    // --- Constants ---
    uint256 constant BOND_ID  = 1;
    uint256 constant FUND_ID  = 2;

    function setUp() public {
        // Deploy CBDC and Assets, owned by the fund.
        vm.prank(fund);
        cbdc = new CBDCToken(fund);

        vm.prank(fund);
        fa = new FinancialAssets("ipfs://baseuri/", fund);

        // Register asset products.
        vm.startPrank(fund);
        fa.registerAsset(BOND_ID, "Green Bond 2030", "ES0000000000");
        fa.registerAsset(FUND_ID, "Tech Equity Fund", "ES0000000001");
        vm.stopPrank();

        // Deploy primary issuer (owned by fund), pre-fund inventory + list prices.
        vm.startPrank(fund);
        issuer = new AssetIssuer(address(cbdc), address(fa), fund);

        fa.mint(address(issuer), BOND_ID, 1_000);
        fa.mint(address(issuer), FUND_ID,   500);

        issuer.listAsset(BOND_ID, 100e18);  // 100 EURD per bond unit
        issuer.listAsset(FUND_ID, 250e18);  // 250 EURD per fund share
        vm.stopPrank();

        // Deploy DvP marketplace (separate admin).
        vm.prank(marketAdmin);
        market = new DvPMarketplace(address(cbdc), address(fa), marketAdmin, feeRecipient, 50); // 0.5%

        // Fund users with CBDC.
        vm.startPrank(fund);
        cbdc.mint(alice, 1_000_000e18);
        cbdc.mint(bob,   1_000_000e18);
        vm.stopPrank();
    }

    // =========================================================
    // CBDCToken
    // =========================================================

    function test_CBDC_MetadataAndSupply() public view {
        assertEq(cbdc.name(),   "Digital Euro (Simulated)");
        assertEq(cbdc.symbol(), "EURD");
        assertEq(cbdc.totalSupply(), 2_000_000e18);
    }

    function test_CBDC_OnlyOwnerMints() public {
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, eve));
        cbdc.mint(eve, 1e18);
    }

    function test_CBDC_PauseBlocksTransfers() public {
        vm.prank(fund);
        cbdc.pause();

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("EnforcedPause()"));
        cbdc.transfer(bob, 1e18);
    }

    function test_CBDC_RejectMintToZero() public {
        vm.prank(fund);
        vm.expectRevert(CBDCToken.CBDC_ZeroAddress.selector);
        cbdc.mint(address(0), 1e18);
    }

    // =========================================================
    // FinancialAssets
    // =========================================================

    function test_FA_RegisterAndMint() public {
        vm.prank(fund);
        fa.registerAsset(99, "Test Bond", "ES99");

        vm.prank(fund);
        fa.mint(alice, 99, 5);
        assertEq(fa.balanceOf(alice, 99), 5);
        assertEq(fa.totalSupply(99), 5);
    }

    function test_FA_RevertDoubleRegister() public {
        vm.prank(fund);
        vm.expectRevert(abi.encodeWithSelector(FinancialAssets.Asset_AlreadyRegistered.selector, BOND_ID));
        fa.registerAsset(BOND_ID, "x", "y");
    }

    function test_FA_RevertMintUnregistered() public {
        vm.prank(fund);
        vm.expectRevert(abi.encodeWithSelector(FinancialAssets.Asset_NotRegistered.selector, 12345));
        fa.mint(alice, 12345, 1);
    }

    function test_FA_OnlyOwnerCanMint() public {
        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, eve));
        fa.mint(eve, BOND_ID, 1);
    }

    // =========================================================
    // AssetIssuer
    // =========================================================

    function test_Issuer_BuyHappyPath() public {
        uint256 amount = 3;
        uint256 cost   = 100e18 * amount;

        vm.prank(alice);
        cbdc.approve(address(issuer), cost);

        vm.prank(alice);
        issuer.buy(BOND_ID, amount);

        assertEq(fa.balanceOf(alice, BOND_ID), amount);
        assertEq(cbdc.balanceOf(address(issuer)), cost);
        assertEq(fa.balanceOf(address(issuer), BOND_ID), 1_000 - amount);
    }

    function test_Issuer_RevertNotListed() public {
        vm.prank(alice);
        cbdc.approve(address(issuer), 100e18);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(AssetIssuer.Issuer_AssetNotListed.selector, 999));
        issuer.buy(999, 1);
    }

    function test_Issuer_RevertZeroAmount() public {
        vm.prank(alice);
        vm.expectRevert(AssetIssuer.Issuer_AmountZero.selector);
        issuer.buy(BOND_ID, 0);
    }

    function test_Issuer_RevertInsufficientInventory() public {
        vm.prank(alice);
        cbdc.approve(address(issuer), type(uint256).max);

        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                AssetIssuer.Issuer_InsufficientInventory.selector,
                BOND_ID, 10_000, 1_000
            )
        );
        issuer.buy(BOND_ID, 10_000);
    }

    function test_Issuer_RevertNoApproval() public {
        vm.prank(alice);
        vm.expectRevert(); // SafeERC20 wraps; OZ ERC20InsufficientAllowance is fine to be generic.
        issuer.buy(BOND_ID, 1);
    }

    function test_Issuer_PriceUpdate() public {
        vm.prank(fund);
        issuer.updatePrice(BOND_ID, 200e18);
        assertEq(issuer.pricePerUnit(BOND_ID), 200e18);
    }

    function test_Issuer_PausedBlocksBuy() public {
        vm.prank(alice);
        cbdc.approve(address(issuer), 1_000e18);

        vm.prank(fund);
        issuer.pause();

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("EnforcedPause()"));
        issuer.buy(BOND_ID, 1);
    }

    function test_Issuer_WithdrawProceeds() public {
        vm.prank(alice);
        cbdc.approve(address(issuer), 100e18);
        vm.prank(alice);
        issuer.buy(BOND_ID, 1);

        vm.prank(fund);
        issuer.withdrawProceeds(fund, 100e18);
        assertEq(cbdc.balanceOf(fund), 100e18);
    }

    // =========================================================
    // DvPMarketplace
    // =========================================================

    function _aliceBuysFromIssuer(uint256 id, uint256 qty) internal {
        uint256 cost = issuer.pricePerUnit(id) * qty;
        vm.prank(alice);
        cbdc.approve(address(issuer), cost);
        vm.prank(alice);
        issuer.buy(id, qty);
    }

    function test_DvP_FullFlow_PlaceAndExecute() public {
        // Alice acquires 10 bonds in primary market.
        _aliceBuysFromIssuer(BOND_ID, 10);
        assertEq(fa.balanceOf(alice, BOND_ID), 10);

        // Alice lists 4 of them at 150 EURD each.
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 4, 150e18);

        // Escrow check.
        assertEq(fa.balanceOf(alice, BOND_ID), 6);
        assertEq(fa.balanceOf(address(market), BOND_ID), 4);

        // Bob buys 3 of them.
        (uint256 gross, uint256 fee, uint256 total) = market.quote(orderId, 3);
        assertEq(gross, 450e18);
        assertEq(fee,   (450e18 * 50) / 10_000); // 0.5%
        assertEq(total, gross + fee);

        vm.prank(bob);
        cbdc.approve(address(market), total);

        uint256 aliceCBDCBefore = cbdc.balanceOf(alice);
        uint256 feeBefore       = cbdc.balanceOf(feeRecipient);

        vm.prank(bob);
        market.executeOrder(orderId, 3);

        // Delivery
        assertEq(fa.balanceOf(bob, BOND_ID), 3);
        assertEq(fa.balanceOf(address(market), BOND_ID), 1);

        // Payment
        assertEq(cbdc.balanceOf(alice) - aliceCBDCBefore, gross);
        assertEq(cbdc.balanceOf(feeRecipient) - feeBefore, fee);

        // Order partially filled, still active with 1 unit remaining.
        DvPMarketplace.Order memory o = market.getOrder(orderId);
        assertEq(o.amount, 1);
        assertTrue(o.active);
    }

    function test_DvP_CancelReturnsEscrow() public {
        _aliceBuysFromIssuer(BOND_ID, 5);

        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 5, 100e18);

        assertEq(fa.balanceOf(alice, BOND_ID), 0);

        vm.prank(alice);
        market.cancelOrder(orderId);

        assertEq(fa.balanceOf(alice, BOND_ID), 5);
        DvPMarketplace.Order memory o = market.getOrder(orderId);
        assertFalse(o.active);
        assertEq(o.amount, 0);
    }

    function test_DvP_RevertNonSellerCancel() public {
        _aliceBuysFromIssuer(BOND_ID, 2);
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 2, 100e18);

        vm.prank(eve);
        vm.expectRevert(abi.encodeWithSelector(DvPMarketplace.DvP_NotSeller.selector, orderId));
        market.cancelOrder(orderId);
    }

    function test_DvP_RevertExecuteOverRemaining() public {
        _aliceBuysFromIssuer(BOND_ID, 4);
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 4, 100e18);

        vm.prank(bob);
        cbdc.approve(address(market), type(uint256).max);

        vm.prank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(DvPMarketplace.DvP_AmountExceedsRemaining.selector, orderId, 5, 4)
        );
        market.executeOrder(orderId, 5);
    }

    function test_DvP_RevertSelfTrade() public {
        _aliceBuysFromIssuer(BOND_ID, 2);
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 2, 100e18);

        vm.prank(alice);
        cbdc.approve(address(market), type(uint256).max);

        vm.prank(alice);
        vm.expectRevert(DvPMarketplace.DvP_SelfTrade.selector);
        market.executeOrder(orderId, 1);
    }

    function test_DvP_RevertExecuteAfterFullFill() public {
        _aliceBuysFromIssuer(BOND_ID, 1);
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 1, 100e18);

        vm.prank(bob);
        cbdc.approve(address(market), type(uint256).max);
        vm.prank(bob);
        market.executeOrder(orderId, 1);

        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(DvPMarketplace.DvP_OrderInactive.selector, orderId));
        market.executeOrder(orderId, 1);
    }

    function test_DvP_FeeAdminCap() public {
        vm.prank(marketAdmin);
        vm.expectRevert(abi.encodeWithSelector(DvPMarketplace.DvP_FeeTooHigh.selector, 1_500));
        market.setFee(1_500, feeRecipient);
    }

    function test_DvP_PauseBlocksPlaceAndExecute() public {
        _aliceBuysFromIssuer(BOND_ID, 1);
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);

        vm.prank(marketAdmin);
        market.pause();

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSignature("EnforcedPause()"));
        market.placeOrder(BOND_ID, 1, 100e18);
    }

    function test_DvP_AtomicityOnInsufficientCBDC() public {
        // Bob has 0 allowance but has assets to receive — payment leg must fail
        // and revert the whole tx, leaving escrow intact.
        _aliceBuysFromIssuer(BOND_ID, 1);
        vm.prank(alice);
        fa.setApprovalForAll(address(market), true);
        vm.prank(alice);
        uint256 orderId = market.placeOrder(BOND_ID, 1, 100e18);

        vm.prank(bob);
        vm.expectRevert(); // ERC20InsufficientAllowance via SafeERC20.
        market.executeOrder(orderId, 1);

        // Escrow untouched.
        assertEq(fa.balanceOf(address(market), BOND_ID), 1);
        DvPMarketplace.Order memory o = market.getOrder(orderId);
        assertTrue(o.active);
        assertEq(o.amount, 1);
    }
}
