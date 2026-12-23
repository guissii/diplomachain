const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const Status = { Unknown: 0n, Valid: 1n, Revoked: 2n, Compromised: 3n };
const Reason = { None: 0, Error: 1, Fraud: 2, Plagiarism: 3 };
const hash = (text) => ethers.sha256(ethers.toUtf8Bytes(text));
const URI = "http://localhost:4000/metadata/abc";

async function fixture() {
  const [admin, ensa, ensa2, other, student, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("DiplomaRegistry", [admin.address]);
  await registry.registerInstitution("ENSA Fès");
  await registry.registerInstitution("Autre université");
  await registry.addIssuer(ensa.address, 1);
  await registry.addIssuer(other.address, 2);
  const issue = (text = "pdf-1", signer = ensa) =>
    registry.connect(signer).issueDiploma(student.address, hash(text), URI);
  return { registry, admin, ensa, ensa2, other, student, stranger, issue };
}

describe("DiplomaRegistry", () => {
  describe("Administration des émetteurs (F4)", () => {
    it("enregistre institutions et émetteurs", async () => {
      const { registry, ensa } = await loadFixture(fixture);
      expect(await registry.institutionName(1)).to.equal("ENSA Fès");
      expect(await registry.institutionOf(ensa.address)).to.equal(1n);
    });

    it("réserve l'administration au propriétaire", async () => {
      const { registry, stranger, ensa } = await loadFixture(fixture);
      const r = registry.connect(stranger);
      const denied = "OwnableUnauthorizedAccount";
      await expect(r.registerInstitution("X")).to.be.revertedWithCustomError(registry, denied);
      await expect(r.addIssuer(stranger.address, 1)).to.be.revertedWithCustomError(registry, denied);
      await expect(r.removeIssuer(ensa.address)).to.be.revertedWithCustomError(registry, denied);
      await expect(r.reportCompromised(ensa.address, 1)).to.be.revertedWithCustomError(registry, denied);
      await expect(r.pause()).to.be.revertedWithCustomError(registry, denied);
      await expect(r.unpause()).to.be.revertedWithCustomError(registry, denied);
    });

    it("valide les entrées d'administration", async () => {
      const { registry, ensa, stranger } = await loadFixture(fixture);
      await expect(registry.registerInstitution("")).to.be.revertedWithCustomError(registry, "EmptyName");
      await expect(registry.addIssuer(ethers.ZeroAddress, 1)).to.be.revertedWithCustomError(registry, "ZeroAddress");
      await expect(registry.addIssuer(stranger.address, 0)).to.be.revertedWithCustomError(registry, "UnknownInstitution");
      await expect(registry.addIssuer(stranger.address, 9)).to.be.revertedWithCustomError(registry, "UnknownInstitution");
      await expect(registry.addIssuer(ensa.address, 2)).to.be.revertedWithCustomError(registry, "AlreadyIssuer");
      await expect(registry.removeIssuer(stranger.address)).to.be.revertedWithCustomError(registry, "NotIssuer");
    });

    it("interdit de renoncer à l'administration", async () => {
      const { registry, admin } = await loadFixture(fixture);
      await expect(registry.renounceOwnership()).to.be.revertedWithCustomError(registry, "RenounceDisabled");
      expect(await registry.owner()).to.equal(admin.address);
    });

    it("transfère l'administration en deux étapes", async () => {
      const { registry, admin, stranger } = await loadFixture(fixture);
      await registry.transferOwnership(stranger.address);
      expect(await registry.owner()).to.equal(admin.address);
      await registry.connect(stranger).acceptOwnership();
      expect(await registry.owner()).to.equal(stranger.address);
    });
  });

  describe("Émission (F1, F5)", () => {
    it("ancre le diplôme et émet Issued", async () => {
      const { registry, ensa, student, issue } = await loadFixture(fixture);
      await expect(issue())
        .to.emit(registry, "Issued")
        .withArgs(1n, student.address, ensa.address, hash("pdf-1"), URI);
      const d = await registry.getDiploma(1);
      expect(d.hash).to.equal(hash("pdf-1"));
      expect(d.issuer).to.equal(ensa.address);
      expect(await registry.diplomasOf(student.address)).to.deep.equal([1n]);
      expect(await registry.idOfHash(hash("pdf-1"))).to.equal(1n);
    });

    it("refuse une adresse non autorisée", async () => {
      const { registry, stranger, issue } = await loadFixture(fixture);
      await expect(issue("x", stranger)).to.be.revertedWithCustomError(registry, "NotIssuer");
    });

    it("refuse les entrées invalides", async () => {
      const { registry, ensa, student } = await loadFixture(fixture);
      const r = registry.connect(ensa);
      await expect(r.issueDiploma(ethers.ZeroAddress, hash("a"), URI)).to.be.revertedWithCustomError(registry, "ZeroAddress");
      await expect(r.issueDiploma(student.address, ethers.ZeroHash, URI)).to.be.revertedWithCustomError(registry, "EmptyHash");
      await expect(r.issueDiploma(student.address, hash("a"), "x".repeat(201))).to.be.revertedWithCustomError(registry, "InvalidURI");
    });

    it("refuse d'ancrer deux fois la même empreinte", async () => {
      const { registry, other, issue } = await loadFixture(fixture);
      await issue();
      await expect(issue()).to.be.revertedWithCustomError(registry, "HashAlreadyIssued").withArgs(1n);
      await expect(issue("pdf-1", other)).to.be.revertedWithCustomError(registry, "HashAlreadyIssued");
    });

    it("émet une promotion par lot, tout ou rien", async () => {
      const { registry, ensa, student } = await loadFixture(fixture);
      const item = (t) => ({ student: student.address, diplomaHash: hash(t), metadataURI: URI });
      await registry.connect(ensa).issueBatch([item("a"), item("b"), item("c")]);
      expect(await registry.diplomaCount()).to.equal(3n);
      await expect(registry.connect(ensa).issueBatch([item("d"), item("a")]))
        .to.be.revertedWithCustomError(registry, "HashAlreadyIssued");
      expect(await registry.diplomaCount()).to.equal(3n);
    });

    it("limite la taille des lots", async () => {
      const { registry, ensa, student } = await loadFixture(fixture);
      const items = Array.from({ length: 51 }, (_, i) => ({
        student: student.address, diplomaHash: hash(`n${i}`), metadataURI: "",
      }));
      await expect(registry.connect(ensa).issueBatch([])).to.be.revertedWithCustomError(registry, "BadBatchSize");
      await expect(registry.connect(ensa).issueBatch(items)).to.be.revertedWithCustomError(registry, "BadBatchSize");
      await registry.connect(ensa).issueBatch(items.slice(0, 50));
      expect(await registry.diplomaCount()).to.equal(50n);
    });

    it("se met en pause sans bloquer vérification ni révocation", async () => {
      const { registry, ensa, issue } = await loadFixture(fixture);
      await issue();
      await registry.pause();
      await expect(issue("b")).to.be.revertedWithCustomError(registry, "EnforcedPause");
      expect((await registry.verify(1, hash("pdf-1"))).valid).to.equal(true);
      await registry.connect(ensa).revokeDiploma(1, Reason.Fraud);
      await registry.unpause();
      await issue("b");
    });
  });

  describe("Vérification (F3)", () => {
    it("retourne validité, émetteur, date et statut", async () => {
      const { registry, ensa, issue } = await loadFixture(fixture);
      await issue();
      const res = await registry.verify(1, hash("pdf-1"));
      expect(res.valid).to.equal(true);
      expect(res.issuer).to.equal(ensa.address);
      expect(res.issuedAt).to.equal(BigInt(await time.latest()));
      expect(res.status).to.equal(Status.Valid);
    });

    it("détecte un PDF modifié ou un identifiant inconnu", async () => {
      const { registry, issue } = await loadFixture(fixture);
      await issue();
      for (const [id, h] of [[1, hash("pdf-1 ")], [42, hash("pdf-1")]]) {
        const res = await registry.verify(id, h);
        expect(res.valid).to.equal(false);
        expect(res.status).to.equal(Status.Unknown);
        expect(res.issuer).to.equal(ethers.ZeroAddress);
      }
      expect(await registry.statusOf(42)).to.equal(Status.Unknown);
      await expect(registry.getDiploma(42)).to.be.revertedWithCustomError(registry, "UnknownDiploma");
    });
  });

  describe("Révocation (F2)", () => {
    it("révoque avec motif et émet Revoked", async () => {
      const { registry, ensa, issue } = await loadFixture(fixture);
      await issue();
      await expect(registry.connect(ensa).revokeDiploma(1, Reason.Plagiarism))
        .to.emit(registry, "Revoked")
        .withArgs(1n, ensa.address, Reason.Plagiarism);
      const res = await registry.verify(1, hash("pdf-1"));
      expect(res.valid).to.equal(false);
      expect(res.status).to.equal(Status.Revoked);
    });

    it("interdit la révocation à un tiers ou à une autre institution", async () => {
      const { registry, other, stranger, student, issue } = await loadFixture(fixture);
      await issue();
      for (const signer of [other, stranger, student]) {
        await expect(registry.connect(signer).revokeDiploma(1, Reason.Fraud))
          .to.be.revertedWithCustomError(registry, "NotAllowedToRevoke");
      }
    });

    it("laisse l'administrateur révoquer", async () => {
      const { registry, issue } = await loadFixture(fixture);
      await issue();
      await registry.revokeDiploma(1, Reason.Fraud);
      expect(await registry.statusOf(1)).to.equal(Status.Revoked);
    });

    it("refuse motif vide, doublon et identifiant inconnu", async () => {
      const { registry, ensa, issue } = await loadFixture(fixture);
      await issue();
      const r = registry.connect(ensa);
      await expect(r.revokeDiploma(1, Reason.None)).to.be.revertedWithCustomError(registry, "ReasonRequired");
      await expect(r.revokeDiploma(9, Reason.Error)).to.be.revertedWithCustomError(registry, "UnknownDiploma");
      await r.revokeDiploma(1, Reason.Error);
      await expect(r.revokeDiploma(1, Reason.Fraud)).to.be.revertedWithCustomError(registry, "AlreadyRevoked");
    });

    it("permet la réémission après erreur, pas après fraude", async () => {
      const { registry, ensa, issue } = await loadFixture(fixture);
      await issue("a");
      await registry.connect(ensa).revokeDiploma(1, Reason.Error);
      await issue("a");
      expect(await registry.idOfHash(hash("a"))).to.equal(2n);
      await registry.connect(ensa).revokeDiploma(2, Reason.Fraud);
      await expect(issue("a")).to.be.revertedWithCustomError(registry, "HashAlreadyIssued");
    });
  });

  describe("Clé volée et rotation", () => {
    it("invalide ce qui a été émis après le vol, pas avant", async () => {
      const { registry, ensa, ensa2, issue } = await loadFixture(fixture);
      await issue("legitime");
      await time.increase(3600);
      const theft = await time.latest();
      await time.increase(10);
      await issue("faux");
      await expect(registry.reportCompromised(ensa.address, theft))
        .to.emit(registry, "IssuerCompromised");
      expect(await registry.statusOf(1)).to.equal(Status.Valid);
      expect(await registry.statusOf(2)).to.equal(Status.Compromised);
      await expect(issue("encore")).to.be.revertedWithCustomError(registry, "NotIssuer");
      await expect(registry.addIssuer(ensa.address, 1)).to.be.revertedWithCustomError(registry, "KeyCompromised");

      // Rotation : la nouvelle clé gère les anciens diplômes et réémet.
      await registry.addIssuer(ensa2.address, 1);
      await issue("faux", ensa2);
      await registry.connect(ensa2).revokeDiploma(1, Reason.Error);
    });

    it("annule les révocations faites avec la clé volée", async () => {
      const { registry, ensa, ensa2, issue } = await loadFixture(fixture);
      await issue("a");
      await issue("b");
      await registry.connect(ensa).revokeDiploma(2, Reason.Fraud); // légitime, avant le vol
      await time.increase(3600);
      const theft = await time.latest();
      await time.increase(10);
      await registry.connect(ensa).revokeDiploma(1, Reason.Fraud); // par le voleur
      await registry.reportCompromised(ensa.address, theft);
      expect(await registry.statusOf(1)).to.equal(Status.Valid);
      expect(await registry.statusOf(2)).to.equal(Status.Revoked);
      // La nouvelle clé peut toujours révoquer réellement le diplôme.
      await registry.addIssuer(ensa2.address, 1);
      await registry.connect(ensa2).revokeDiploma(1, Reason.Plagiarism);
      expect(await registry.statusOf(1)).to.equal(Status.Revoked);
    });

    it("valide la date de compromission", async () => {
      const { registry, ensa } = await loadFixture(fixture);
      const future = (await time.latest()) + 1000;
      await expect(registry.reportCompromised(ensa.address, 0)).to.be.revertedWithCustomError(registry, "InvalidDate");
      await expect(registry.reportCompromised(ensa.address, future)).to.be.revertedWithCustomError(registry, "InvalidDate");
      await expect(registry.reportCompromised(ethers.ZeroAddress, 1)).to.be.revertedWithCustomError(registry, "ZeroAddress");
    });

    it("signale une clé déjà retirée", async () => {
      const { registry, ensa, issue } = await loadFixture(fixture);
      await issue();
      await registry.removeIssuer(ensa.address);
      expect(await registry.statusOf(1)).to.equal(Status.Valid);
      await registry.reportCompromised(ensa.address, 1);
      expect(await registry.statusOf(1)).to.equal(Status.Compromised);
    });
  });

  describe("Méta-transactions EIP-712 (bonus)", () => {
    async function signed(ctx, signer, overrides = {}) {
      const domain = {
        name: "DiplomaRegistry", version: "1",
        chainId: (await ethers.provider.getNetwork()).chainId,
        verifyingContract: await ctx.registry.getAddress(),
      };
      const types = {
        Issue: [
          { name: "student", type: "address" },
          { name: "diplomaHash", type: "bytes32" },
          { name: "metadataURI", type: "string" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      };
      const value = {
        student: ctx.student.address, diplomaHash: hash("sig"), metadataURI: URI,
        nonce: await ctx.registry.nonces(signer.address),
        deadline: (await time.latest()) + 600,
        ...overrides,
      };
      const signature = await signer.signTypedData(domain, types, value);
      const send = () =>
        ctx.registry.connect(ctx.stranger).issueDiplomaBySig(
          value.student, value.diplomaHash, value.metadataURI, value.deadline, ctx.ensa.address, signature);
      return send;
    }

    it("laisse un relayeur soumettre une émission signée", async () => {
      const ctx = await loadFixture(fixture);
      const send = await signed(ctx, ctx.ensa);
      await send();
      expect((await ctx.registry.getDiploma(1)).issuer).to.equal(ctx.ensa.address);
      expect(await ctx.registry.nonces(ctx.ensa.address)).to.equal(1n);
      await expect(send()).to.be.revertedWithCustomError(ctx.registry, "NotIssuer"); // rejeu
    });

    it("refuse une signature d'un autre compte ou expirée", async () => {
      const ctx = await loadFixture(fixture);
      const forged = await signed(ctx, ctx.stranger);
      await expect(forged()).to.be.revertedWithCustomError(ctx.registry, "NotIssuer");
      const expired = await signed(ctx, ctx.ensa, { deadline: 1 });
      await expect(expired()).to.be.revertedWithCustomError(ctx.registry, "SignatureExpired");
    });
  });
});
