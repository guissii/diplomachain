import { ethers } from "ethers";
import config from "./contract.json";

export const RPC_URL = import.meta.env.VITE_RPC_URL || "http://127.0.0.1:8545";
export const IS_LOCAL = config.chainId === 31337;
export const CONFIG = config;

export const readProvider = new ethers.JsonRpcProvider(RPC_URL, undefined, { cacheTimeout: -1 });
export const readContract = new ethers.Contract(config.address, config.abi, readProvider);
export const contractWith = (signer) => new ethers.Contract(config.address, config.abi, signer);

export const STATUS = ["Inconnu", "Valide", "Révoqué", "Clé compromise"];
export const REASON = ["—", "Erreur de saisie", "Fraude", "Plagiat"];

export async function fileBytes(file) {
  return new Uint8Array(await file.arrayBuffer());
}

/** SHA-256 calculé dans le navigateur : le fichier ne quitte pas le poste pour le hachage. */
export async function hashFile(file) {
  return ethers.sha256(await fileBytes(file));
}

export function toBase64(bytes) {
  return ethers.encodeBase64(bytes);
}

export async function signedAuth(signer, action, target) {
  const timestamp = Date.now();
  const signature = await signer.signMessage(`DiplomaChain:${action}:${target}:${timestamp}`);
  return { address: await signer.getAddress(), signature, timestamp: String(timestamp) };
}

export async function documentRequest(signer, uri, method = "GET") {
  const id = uri.split("/").pop();
  const auth = await signedAuth(signer, method === "DELETE" ? "erase" : "read", id);
  const res = await fetch(uri, {
    method,
    headers: { "x-address": auth.address, "x-signature": auth.signature, "x-timestamp": auth.timestamp },
  });
  if (res.status === 204) return null;
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
}

export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const date = (seconds) => new Date(Number(seconds) * 1000).toLocaleString("fr-FR");

const MESSAGES = {
  NotIssuer: "Ce compte n'est pas un émetteur autorisé.",
  HashAlreadyIssued: "Ce PDF est déjà ancré sur la blockchain.",
  AlreadyRevoked: "Ce diplôme est déjà révoqué.",
  NotAllowedToRevoke: "Vous n'avez pas le droit de révoquer ce diplôme.",
  OwnableUnauthorizedAccount: "Action réservée à l'administrateur.",
  EnforcedPause: "Les émissions sont suspendues (contrat en pause).",
  AlreadyIssuer: "Cette adresse est déjà émettrice.",
  KeyCompromised: "Cette clé a été déclarée compromise.",
  UnknownInstitution: "Institution inconnue.",
  ZeroAddress: "Adresse nulle interdite.",
};

export function errorMessage(error) {
  const data = error?.data ?? error?.info?.error?.data?.data ?? error?.info?.error?.data;
  if (typeof data === "string") {
    const parsed = readContract.interface.parseError(data);
    if (parsed) return MESSAGES[parsed.name] || parsed.name;
  }
  const name = error?.revert?.name;
  if (name) return MESSAGES[name] || name;
  if (error?.code === "ACTION_REJECTED") return "Transaction refusée dans le wallet.";
  return error?.shortMessage || error?.message || String(error);
}

/** Lit les événements par tranches (les RPC publics limitent la plage). */
export async function queryEvents(name) {
  const last = await readProvider.getBlockNumber();
  const all = [];
  for (let from = config.deployBlock; from <= last; from += 10000) {
    all.push(...(await readContract.queryFilter(name, from, Math.min(from + 9999, last))));
  }
  return all;
}
