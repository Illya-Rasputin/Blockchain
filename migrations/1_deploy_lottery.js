var contract = artifacts.require("Lottery");

module.exports = function (deployer) {
  deployer.deploy(contract);
};