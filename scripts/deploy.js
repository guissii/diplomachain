const fs = require("fs");
const path = require("path");
const { ethers, artifacts, network } = require("hardhat");

async function main() {
  const [admin, localIssuer] = await ethers.getSigners();
  const registry = await ethers.deployContract("DiplomaRegistry", [admin.address]);
  const receipt = await registry.deploymentTransaction().wait();
  const address = await registry.getAddress();

  // En local, le compte n°1 est l'émetteur ; sur testnet, ISSUER_ADDRESS ou le déployeur.
  const issuer = process.env.ISSUER_ADDRESS || (localIssuer ?? admin).address;
  await (await registry.registerInstitution("ENSA Fès (démo)")).wait();
  await (await registry.addIssuer(issuer, 1)).wait();

  const { abi } = await artifacts.readArtifact("DiplomaRegistry");
  const { chainId } = await ethers.provider.getNetwork();
  const out = path.join(__dirname, "..", "web", "src", "contract.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(
    out,
    JSON.stringify({ address, chainId: Number(chainId), deployBlock: receipt.blockNumber, abi }, null, 2),
  );

  console.log(`Réseau          : ${network.name} (chainId ${chainId})`);
  console.log(`DiplomaRegistry : ${address}`);
  console.log(`Administrateur  : ${admin.address}`);
  console.log(`Émetteur ENSA   : ${issuer}`);
  console.log(`Gas déploiement : ${receipt.gasUsed}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
