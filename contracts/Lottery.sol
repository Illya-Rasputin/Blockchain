// SPDX-License-Identifier: MIT
pragma solidity ^0.8.18;

contract Lottery {
    address public manager;
    string public lotName;
    uint256 public minimumBid;
    uint256 public auctionEndTime;
    uint256 public highestBid;
    address payable public highestBidder;
    address payable public winner;
    uint256 public organizerProceeds;
    bool public auctionCreated;
    bool public auctionEnded;
    bool public auctionCancelled;

    mapping(address => uint256) public refunds;

    event AuctionCreated(string lotName, uint256 minimumBid, uint256 auctionEndTime);
    event BidPlaced(address indexed bidder, uint256 amount);
    event AuctionEnded(address indexed winner, uint256 winningBid);
    event AuctionCancelled();
    event RefundWithdrawn(address indexed bidder, uint256 amount);
    event ProceedsWithdrawn(address indexed organizer, uint256 amount);

    modifier onlyManager() {
        require(msg.sender == manager, "Only organizer");
        _;
    }

    constructor() {
        manager = msg.sender;
    }

    function createAuction(
        string calldata name,
        uint256 minBid,
        uint256 endTime
    ) external onlyManager {
        require(!auctionCreated, "Auction already created");
        require(bytes(name).length > 0, "Lot name is required");
        require(minBid > 0, "Minimum bid must be positive");
        require(endTime > block.timestamp, "End time must be in the future");

        lotName = name;
        minimumBid = minBid;
        auctionEndTime = endTime;
        auctionCreated = true;

        emit AuctionCreated(name, minBid, endTime);
    }

    function placeBid() external payable {
        require(auctionCreated, "Auction not created");
        require(!auctionEnded && !auctionCancelled, "Auction is not active");
        require(block.timestamp < auctionEndTime, "Auction time has ended");
        require(msg.value >= minimumBid, "Bid is below the minimum");
        require(msg.value > highestBid, "Bid must exceed the highest bid");

        if (highestBidder != address(0)) {
            refunds[highestBidder] += highestBid;
        }

        highestBid = msg.value;
        highestBidder = payable(msg.sender);

        emit BidPlaced(msg.sender, msg.value);
    }

    function endAuction() external {
        require(auctionCreated, "Auction not created");
        require(!auctionEnded && !auctionCancelled, "Auction is not active");
        require(
            msg.sender == manager || block.timestamp >= auctionEndTime,
            "Only organizer can end auction early"
        );

        auctionEnded = true;
        if (highestBidder != address(0)) {
            winner = highestBidder;
            organizerProceeds = highestBid;
        }

        emit AuctionEnded(winner, highestBid);
    }

    function cancelAuction() external onlyManager {
        require(auctionCreated, "Auction not created");
        require(!auctionEnded && !auctionCancelled, "Auction is not active");
        require(block.timestamp < auctionEndTime, "Auction time has ended");

        auctionCancelled = true;
        if (highestBidder != address(0)) {
            refunds[highestBidder] += highestBid;
        }

        emit AuctionCancelled();
    }

    function withdrawRefund() external {
        uint256 amount = refunds[msg.sender];
        require(amount > 0, "No refund available");

        refunds[msg.sender] = 0;
        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "Refund transfer failed");

        emit RefundWithdrawn(msg.sender, amount);
    }

    function withdrawProceeds() external onlyManager {
        uint256 amount = organizerProceeds;
        require(amount > 0, "No proceeds available");

        organizerProceeds = 0;
        (bool success, ) = payable(manager).call{value: amount}("");
        require(success, "Proceeds transfer failed");

        emit ProceedsWithdrawn(manager, amount);
    }

    function getBalance() external view returns (uint256) {
        return address(this).balance;
    }
}
