import { network } from "hardhat";

async function main() {
  const { ethers } = await network.create();
  const lottery = await ethers.deployContract("Lottery");
  await lottery.waitForDeployment();
  console.log("Lottery deployed to:", await lottery.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});